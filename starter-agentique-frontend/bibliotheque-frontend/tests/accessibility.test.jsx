// @vitest-environment jsdom
// Contrôle automatique d'accessibilité de chaque écran (jalon 7) avec axe-core.
//
// Comment : chaque route est affichée dans son gabarit réel (Layout, gardes de
// rôle), avec une API simulée remplie de données fictives, puis axe-core
// analyse la page (règles WCAG 2.x A et AA).
// Limite connue : jsdom ne calcule pas les couleurs ; le contraste n'est donc
// pas vérifié ici (il l'est dans le navigateur par les tests e2e/).
// Vérifie aussi le lien d'évitement, le titre de l'onglet et le déplacement du
// focus à chaque changement de page.

import axe from 'axe-core';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/App.jsx';

const BOOK = { isbn: '9791099999016', title: 'Les Jardins de brume', category: 'Roman', authors: ['Léonie Martel'], available: true };
const page = (items) => ({ items, page: 1, pageSize: 20, total: items.length });
const CLIENT = {
  id: '22222222-2222-4222-8222-222222222222', lastName: 'Fictive', firstName: 'Alice', street: 'Rue des Tilleuls',
  number: '12', postalCode: '1000', city: 'Bruxelles', email: 'alice.fictive@example.test',
  maskedNationalNumber: '••••••••-105', createdAt: '2026-12-01T10:00:00.000Z',
};
const LINE = {
  loanId: '33333333-3333-4333-8333-333333333333', number: 'EMP-000001',
  client: { id: CLIENT.id, lastName: 'Fictive', firstName: 'Alice' }, isbn: BOOK.isbn, title: BOOK.title,
  copyId: '44444444-4444-4444-8444-444444444444', copyNumber: 1, loanDate: '2026-12-10', returnDate: null,
};

vi.mock('../src/api/catalogApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchCategories: vi.fn(async () => ({ items: [{ id: 1, name: 'Roman' }] })),
  fetchBooks: vi.fn(async () => page([BOOK])),
  fetchBook: vi.fn(async () => ({
    isbn: BOOK.isbn, title: BOOK.title, category: { id: 1, name: 'Roman' },
    authors: [{ id: 'a1', firstName: 'Léonie', lastName: 'Martel' }], available: true, availableCopies: 2, totalCopies: 3,
  })),
  fetchAuthors: vi.fn(async () => page([{ id: 'a1', firstName: 'Léonie', lastName: 'Martel' }])),
}));
vi.mock('../src/api/catalogAdminApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchCopies: vi.fn(async () => ({ items: [{ id: 'c1', copyNumber: 1, publisher: 'Éditions Fictives', available: true }] })),
}));
vi.mock('../src/api/clientsApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchClients: vi.fn(async () => page([CLIENT])),
  fetchClient: vi.fn(async () => CLIENT),
}));
vi.mock('../src/api/loansApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchLoans: vi.fn(async () => page([LINE])),
  fetchMyLoans: vi.fn(async () => page([{ id: LINE.loanId, isbn: BOOK.isbn, copyNumber: 1, title: BOOK.title, category: 'Roman', loanDate: '2026-12-10', returnDate: null }])),
}));
vi.mock('../src/api/recommendationsApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchQuota: vi.fn(async () => ({ used: 1, remaining: 2, limit: 3, nextAvailableAt: null })),
  fetchRecommendationHistory: vi.fn(async () => ({
    items: [{ id: 1, createdAt: '2026-12-15T10:00:00Z', attempt: 1, books: [BOOK] }], page: 1, pageSize: 5, total: 1,
  })),
}));
vi.mock('../src/api/errorReporter.js', () => ({ reportError: vi.fn() }));

// Session simulée, modifiable test par test.
let auth;
vi.mock('../src/auth/AuthContext.jsx', () => ({ useAuth: () => auth }));
const asRole = (role) => ({
  status: role ? 'authenticated' : 'anonymous',
  user: role ? { role, firstName: 'Alice' } : null,
  signIn: vi.fn(),
  signOut: vi.fn(),
});

async function expectNoViolations() {
  const results = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    // jsdom ne calcule pas le rendu : le contraste est vérifié dans le navigateur (e2e).
    rules: { 'color-contrast': { enabled: false } },
  });
  const summary = results.violations.map((violation) =>
    `${violation.id} : ${violation.help} → ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`);
  expect(summary).toEqual([]);
}

beforeEach(() => {
  // jsdom ne fournit pas requestAnimationFrame partout : on l'exécute aussitôt.
  vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(callback, 0));
  vi.stubGlobal('cancelAnimationFrame', (id) => clearTimeout(id));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.title = '';
});

const ROUTES = [
  ['/', null, /Bienvenue|Bibliothèque/],
  ['/catalogue', null, 'Catalogue'],
  [`/catalogue/${BOOK.isbn}`, null, BOOK.title],
  ['/connexion', null, 'Connexion'],
  ['/page-inexistante', null, /introuvable/i],
  ['/mon-espace', 'client', 'Mon espace'],
  ['/mon-espace/recommandations', 'client', 'Mes recommandations'],
  ['/gestion', 'bibliothecaire', /Gestion|Espace/],
  ['/gestion/livres', 'bibliothecaire', /Livres|livres/],
  ['/gestion/livres/nouveau', 'bibliothecaire', /livre/i],
  [`/gestion/livres/${BOOK.isbn}`, 'bibliothecaire', /Modifier/],
  ['/gestion/auteurs', 'bibliothecaire', /Auteurs/],
  ['/gestion/categories', 'bibliothecaire', /Catégories/],
  ['/gestion/clients', 'bibliothecaire', /Clients/],
  ['/gestion/clients/nouveau', 'bibliothecaire', /client/i],
  [`/gestion/clients/${CLIENT.id}`, 'bibliothecaire', 'Alice Fictive'],
  ['/gestion/emprunts', 'bibliothecaire', /Emprunts/],
  ['/gestion/emprunts/nouveau', 'bibliothecaire', /emprunt/i],
];

describe('Accessibilité automatique de chaque écran (axe-core)', () => {
  it.each(ROUTES)('%s (rôle : %s)', async (path, role, heading) => {
    auth = asRole(role);
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { level: 1, name: heading });
    // Laisser les chargements simulés se terminer avant l'analyse.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    await expectNoViolations();
  });
});

// Lien « Retour » (2026-12-16) : un seul, en bas de chaque page (pied de page,
// après le contenu), vers la page parente quand on arrive directement ;
// absent de l'accueil ouvert en premier (rien avant lui).
const EXPECTED_BACK = {
  '/': null,
  '/catalogue': 'Accueil',
  [`/catalogue/${BOOK.isbn}`]: 'Catalogue',
  '/connexion': 'Accueil',
  '/page-inexistante': 'Accueil',
  '/mon-espace': 'Accueil',
  '/mon-espace/recommandations': 'Mon espace',
  '/gestion': 'Accueil',
  '/gestion/livres': 'Gestion',
  '/gestion/livres/nouveau': 'Livres',
  [`/gestion/livres/${BOOK.isbn}`]: 'Livres',
  '/gestion/auteurs': 'Gestion',
  '/gestion/categories': 'Gestion',
  '/gestion/clients': 'Gestion',
  '/gestion/clients/nouveau': 'Clients',
  [`/gestion/clients/${CLIENT.id}`]: 'Clients',
  '/gestion/emprunts': 'Gestion',
  '/gestion/emprunts/nouveau': 'Emprunts',
};

describe('Lien « Retour » en bas de chaque page', () => {
  it.each(ROUTES)('%s', async (path, role, heading) => {
    auth = asRole(role);
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { level: 1, name: heading });
    const links = screen.queryAllByRole('link', { name: /^Retour/ });
    if (EXPECTED_BACK[path] === null) {
      expect(links).toHaveLength(0);
      return;
    }
    // Un seul lien de retour (les anciens liens ont été fusionnés).
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toBe(`← Retour : ${EXPECTED_BACK[path]}`);
    const footer = screen.getByRole('contentinfo');
    expect(footer.contains(links[0])).toBe(true);
    expect(screen.getByRole('main').compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('Navigation au clavier et lecteur d\'écran', () => {
  it("propose un lien d'évitement vers le contenu, premier élément atteint au clavier", async () => {
    auth = asRole(null);
    render(<MemoryRouter initialEntries={['/catalogue']}><AppRoutes /></MemoryRouter>);
    await userEvent.tab();
    const skip = screen.getByRole('link', { name: 'Aller au contenu' });
    expect(document.activeElement).toBe(skip);
    expect(skip.getAttribute('href')).toBe('#contenu');
    expect(document.getElementById('contenu').tagName).toBe('MAIN');
  });

  it("met à jour le titre de l'onglet et place le focus sur le contenu après un changement de page", async () => {
    auth = asRole(null);
    render(<MemoryRouter initialEntries={['/']}><AppRoutes /></MemoryRouter>);
    await waitFor(() => expect(document.title).not.toBe(''));
    // Premier affichage : le focus n'est pas déplacé.
    expect(document.activeElement).not.toBe(document.getElementById('contenu'));

    await userEvent.click(screen.getByRole('link', { name: 'Catalogue' }));
    await waitFor(() => expect(document.title).toBe('Catalogue — Bibliothèque'));
    expect(document.activeElement).toBe(document.getElementById('contenu'));
  });
});
