// @vitest-environment jsdom
// Tests du lien « Retour : <page appelante> » dans un vrai routeur (pages
// factices) : retour à la page appelante telle qu'on l'a laissée, repli vers
// la page parente, survie à F5 grâce à la note d'historique, note vérifiée,
// et aucun texte de recherche dans la note.

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, Link, MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BackLink } from '../src/components/BackLink.jsx';
import { useUnsavedChangesGuard } from '../src/hooks/useUnsavedChangesGuard.js';

const NOTE = 'bibliothequeRetour';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  // Historique jsdom remis à zéro entre deux tests.
  window.history.replaceState(null, '', '/');
});

function Shell() {
  const location = useLocation();
  return (
    <>
      <BackLink />
      <main>
        <Outlet />
        <p data-testid="url">{location.pathname + location.search}</p>
      </main>
    </>
  );
}

const page = (title, links = []) => (
  <>
    <h1>{title}</h1>
    {links.map(([to, text]) => <Link key={to} to={to}>{text}</Link>)}
  </>
);

// Page avec une saisie non enregistrée (garde active en permanence).
function DirtyPage() {
  useUnsavedChangesGuard(true);
  return <h1>Formulaire</h1>;
}

const routes = (
  <Routes>
    <Route element={<Shell />}>
      <Route path="/" element={page('Accueil', [['/catalogue', 'Vers le catalogue']])} />
      <Route path="/catalogue" element={page('Catalogue', [['/catalogue?page=2', 'Page 2'], ['/catalogue/9791099999042', 'Ouvrir le livre']])} />
      <Route path="/catalogue/:isbn" element={page('Livre')} />
      <Route path="/gestion/clients" element={page('Clients', [['/gestion/clients/abc', 'Ouvrir le client']])} />
      <Route path="/gestion/clients/:id" element={page('Fiche du client', [['/catalogue/9791099999042', 'Voir le livre']])} />
      <Route path="/mon-espace/recommandations" element={page('Recommandations', [['/gestion/livres/nouveau', 'Ajouter']])} />
      <Route path="/gestion/livres/nouveau" element={<DirtyPage />} />
    </Route>
  </Routes>
);

const renderMemory = (url) => render(<MemoryRouter initialEntries={[url]}>{routes}</MemoryRouter>);
const backLink = () => screen.queryByRole('link', { name: /^Retour : / });
const url = () => screen.getByTestId('url').textContent;

describe('Lien de retour vers la page appelante', () => {
  it('nomme la page appelante et y ramène telle qu\'on l\'a laissée (recherche comprise)', async () => {
    renderMemory('/gestion/clients?q=Fictive');
    await userEvent.click(screen.getByRole('link', { name: 'Ouvrir le client' }));
    await userEvent.click(screen.getByRole('link', { name: 'Voir le livre' }));
    // Appelante = fiche du client, pas le catalogue (parent du fil d'Ariane).
    expect(backLink().textContent).toBe('Retour : Fiche du client');
    await userEvent.click(backLink());
    expect(url()).toBe('/gestion/clients/abc');
    expect(backLink().textContent).toBe('Retour : Clients');
    await userEvent.click(backLink());
    expect(url()).toBe('/gestion/clients?q=Fictive');
  });

  it('ignore une nouvelle recherche sur la même page : le retour vise la vraie page appelante', async () => {
    renderMemory('/');
    await userEvent.click(screen.getByRole('link', { name: 'Vers le catalogue' }));
    await userEvent.click(screen.getByRole('link', { name: 'Page 2' }));
    expect(backLink().textContent).toBe('Retour : Accueil');
    await userEvent.click(backLink());
    expect(url()).toBe('/');
  });

  it('sans page appelante (adresse ouverte directement), mène à la page parente ; rien sur l\'accueil', () => {
    renderMemory('/gestion/clients/abc');
    expect(backLink().textContent).toBe('Retour : Clients');
    expect(backLink().getAttribute('href')).toBe('/gestion/clients');
    cleanup();
    renderMemory('/');
    expect(backLink()).toBeNull();
  });
});

describe('Saisie non enregistrée', () => {
  it('le lien de retour demande confirmation ; refus = on reste, accord = on revient', async () => {
    renderMemory('/mon-espace/recommandations');
    await userEvent.click(screen.getByRole('link', { name: 'Ajouter' }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    await userEvent.click(backLink());
    expect(url()).toBe('/gestion/livres/nouveau');
    await userEvent.click(backLink());
    expect(url()).toBe('/mon-espace/recommandations');
    expect(confirm).toHaveBeenCalledTimes(2);
  });
});

describe('Note dans l\'historique de l\'onglet (F5)', () => {
  it('après F5, retrouve la page appelante grâce à la note', () => {
    window.history.replaceState({ [NOTE]: { from: '/mon-espace/recommandations', steps: 1 } }, '', '/catalogue/9791099999042');
    render(<BrowserRouter>{routes}</BrowserRouter>);
    // Sans la note, ce serait « Retour : Catalogue » (page parente).
    expect(backLink().textContent).toBe('Retour : Mes recommandations');
  });

  it.each([
    ['adresse externe', { from: 'https://exemple.test/piege', steps: 1 }],
    ['page inconnue', { from: '/inconnue', steps: 1 }],
    ['nombre de pas invalide', { from: '/mon-espace/recommandations', steps: 0 }],
    ['nombre de pas trop grand', { from: '/mon-espace/recommandations', steps: 500 }],
    ['note qui n\'est pas un objet', 'texte'],
  ])('note invalide (%s) : ignorée, retour vers la page parente', (_cas, note) => {
    window.history.replaceState({ [NOTE]: note }, '', '/catalogue/9791099999042');
    render(<BrowserRouter>{routes}</BrowserRouter>);
    expect(backLink().textContent).toBe('Retour : Catalogue');
    expect(backLink().getAttribute('href')).toBe('/catalogue');
  });

  it('écrit seulement le chemin de la page appelante, jamais le texte de la recherche', async () => {
    window.history.replaceState(null, '', '/gestion/clients?q=85.07.30-033.61');
    render(<BrowserRouter>{routes}</BrowserRouter>);
    await userEvent.click(screen.getByRole('link', { name: 'Ouvrir le client' }));
    expect(window.history.state[NOTE]).toEqual({ from: '/gestion/clients', steps: 1 });
    expect(JSON.stringify(window.history.state)).not.toContain('85.07');
    // Rien dans le stockage du navigateur.
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});
