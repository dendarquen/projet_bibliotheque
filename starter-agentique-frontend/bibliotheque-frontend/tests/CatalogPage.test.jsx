// @vitest-environment jsdom
// Tests de l'écran catalogue avec Testing Library (validée le 2026-12-15).
//
// Pourquoi Testing Library : les éléments sont cherchés comme un utilisateur
// les perçoit (rôle, libellé, texte visible) et non par classe CSS ; un test
// qui trouve « le champ libellé Titre ou auteur » vérifie du même coup que ce
// libellé existe et est bien associé (accessibilité).
// Pourquoi user-event : il reproduit une vraie interaction (frappe touche par
// touche, clic avec focus) plutôt qu'un événement isolé.
// L'API est simulée : aucun backend ni donnée réelle (docs/rules/development.md).

import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/httpClient.js';
import { CatalogPage } from '../src/pages/CatalogPage.jsx';

vi.mock('../src/api/catalogApi.js', () => ({
  fetchCategories: vi.fn(),
  fetchBooks: vi.fn(),
}));
const { fetchBooks, fetchCategories } = await import('../src/api/catalogApi.js');

beforeEach(() => {
  fetchCategories.mockResolvedValue({ items: [{ id: 1, name: 'Roman' }, { id: 2, name: 'Policier' }] });
});

// Pourquoi un nettoyage explicite : sans les globals de Vitest, Testing
// Library ne peut pas démonter automatiquement le rendu entre deux tests.
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderAt(url) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/catalogue" element={<CatalogPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function booksPage(items, { page = 1, total = items.length } = {}) {
  return { items, page, pageSize: 10, total };
}

const availableBook = { isbn: '9791099999011', title: 'Les Jardins de brume', category: 'Roman', authors: ['Léonie Martel'], available: true };
const unavailableBook = { isbn: '9791099999042', title: "L'Horloger de minuit", category: 'Policier', authors: [], available: false };

describe('CatalogPage', () => {
  it('affiche les livres avec leur disponibilité en texte', async () => {
    fetchBooks.mockResolvedValue(booksPage([availableBook, unavailableBook]));
    renderAt('/catalogue');

    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByRole('heading', { name: 'Les Jardins de brume' })).toBeTruthy();
    expect(within(items[0]).getByText('Disponible')).toBeTruthy();
    expect(within(items[1]).getByText('Indisponible')).toBeTruthy();
    expect(within(items[1]).getByText(/Auteur inconnu/)).toBeTruthy();
  });

  it('propose les catégories reçues de l\'API dans le filtre', async () => {
    fetchBooks.mockResolvedValue(booksPage([]));
    renderAt('/catalogue');

    const select = screen.getByLabelText('Catégorie');
    expect(await within(select).findByRole('option', { name: 'Policier' })).toBeTruthy();
    expect(within(select).getAllByRole('option')).toHaveLength(3);
  });

  it("lit les critères dans l'URL et les transmet à l'API", async () => {
    fetchBooks.mockResolvedValue(booksPage([], { page: 2 }));
    renderAt('/catalogue?q=brume&category=1&page=2');

    await screen.findByText('Aucun livre ne correspond à votre recherche.');
    expect(fetchBooks).toHaveBeenCalledWith({ q: 'brume', category: '1', page: 2 }, expect.anything());
    expect(screen.getByLabelText('Titre ou auteur').value).toBe('brume');
  });

  it('lance une recherche saisie au clavier et repart de la page 1', async () => {
    const user = userEvent.setup();
    fetchBooks.mockResolvedValue(booksPage([availableBook]));
    renderAt('/catalogue?page=3');
    await screen.findAllByRole('listitem');

    await user.type(screen.getByLabelText('Titre ou auteur'), 'martel');
    await user.click(screen.getByRole('button', { name: 'Rechercher' }));

    expect(fetchBooks).toHaveBeenLastCalledWith({ q: 'martel', category: '', page: 1 }, expect.anything());
  });

  it('demande la page suivante au clic et désactive « Page précédente » en page 1', async () => {
    const user = userEvent.setup();
    fetchBooks.mockResolvedValue(booksPage([availableBook], { total: 25 }));
    renderAt('/catalogue');
    await screen.findAllByRole('listitem');

    expect(screen.getByRole('button', { name: 'Page précédente' }).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Page suivante' }));

    expect(fetchBooks).toHaveBeenLastCalledWith({ q: '', category: '', page: 2 }, expect.anything());
  });

  it("affiche littéralement un titre contenant du HTML (pas d'exécution)", async () => {
    const malicious = { ...availableBook, title: '<img src=x onerror="alert(1)">' };
    fetchBooks.mockResolvedValue(booksPage([malicious]));
    const { container } = renderAt('/catalogue');

    expect(await screen.findByRole('heading', { name: '<img src=x onerror="alert(1)">' })).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
  });

  it("annonce l'erreur de l'API dans une alerte", async () => {
    fetchBooks.mockRejectedValue(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Le serveur est injoignable.' }));
    renderAt('/catalogue');

    expect((await screen.findByRole('alert')).textContent).toBe('Le serveur est injoignable.');
  });

  it('indique un chargement en cours, annoncé aux lecteurs d\'écran', () => {
    fetchBooks.mockReturnValue(new Promise(() => {}));
    renderAt('/catalogue');

    expect(screen.getByRole('status').textContent).toBe('Chargement du catalogue…');
  });
});
