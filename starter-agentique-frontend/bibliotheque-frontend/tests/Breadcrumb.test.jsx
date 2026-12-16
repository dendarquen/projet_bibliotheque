// @vitest-environment jsdom
// Tests du composant fil d'Ariane dans un vrai routeur (pages factices).
// Sa présence sur les vraies pages est couverte par tests/accessibility.test.jsx.

import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { Breadcrumb } from '../src/components/Breadcrumb.jsx';

afterEach(cleanup);

function Shell() {
  const location = useLocation();
  return (
    <>
      <Breadcrumb />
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

function renderAt(url) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route element={<Shell />}>
          <Route path="/" element={page('Accueil')} />
          <Route path="/catalogue" element={page('Catalogue', [['/catalogue?category=2&page=2', 'Filtrer'], ['/catalogue/9791099999042', 'Ouvrir le livre']])} />
          <Route path="/catalogue/:isbn" element={page('Livre')} />
          <Route path="/gestion/livres/nouveau" element={page('Ajouter un livre')} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('Fil d\'Ariane', () => {
  it('liste ordonnée nommée, page courante marquée et non cliquable', () => {
    renderAt('/gestion/livres/nouveau');
    const nav = screen.getByRole('navigation', { name: "Fil d'Ariane" });
    const items = within(nav).getAllByRole('listitem');
    expect(nav.querySelector('ol')).not.toBeNull();
    expect(items.map((item) => item.textContent)).toEqual(['Accueil', 'Gestion', 'Livres', 'Ajouter un livre']);
    expect(within(nav).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/', '/gestion', '/gestion/livres']);
    expect(items.at(-1).getAttribute('aria-current')).toBe('page');
    expect(within(items.at(-1)).queryByRole('link')).toBeNull();
  });

  it('est placé avant le contenu principal', () => {
    renderAt('/catalogue');
    const nav = screen.getByRole('navigation', { name: "Fil d'Ariane" });
    expect(nav.compareDocumentPosition(screen.getByRole('main')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('n\'apparaît pas sur l\'accueil (sommet du site)', () => {
    renderAt('/');
    expect(screen.queryByRole('navigation', { name: "Fil d'Ariane" })).toBeNull();
  });

  it('« Catalogue » ramène au catalogue tel qu\'on l\'a laissé (filtre et page)', async () => {
    const user = userEvent.setup();
    renderAt('/catalogue');
    await user.click(screen.getByRole('link', { name: 'Filtrer' }));
    await user.click(screen.getByRole('link', { name: 'Ouvrir le livre' }));
    const nav = screen.getByRole('navigation', { name: "Fil d'Ariane" });
    await user.click(within(nav).getByRole('link', { name: 'Catalogue' }));
    expect(screen.getByTestId('url').textContent).toBe('/catalogue?category=2&page=2');
  });
});
