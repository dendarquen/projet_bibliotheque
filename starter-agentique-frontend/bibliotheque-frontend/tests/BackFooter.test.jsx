// @vitest-environment jsdom
// Tests du lien « Retour » en bas de page (BackFooter), dans un vrai routeur.
// Pages factices : seul le comportement du lien est vérifié ici ; sa présence
// sur les vraies pages est couverte par tests/accessibility.test.jsx.

import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { BackFooter } from '../src/components/BackFooter.jsx';

afterEach(cleanup);

function Shell() {
  const location = useLocation();
  return (
    <>
      <main>
        <Outlet />
        <p data-testid="url">{location.pathname + location.search}</p>
      </main>
      <BackFooter />
    </>
  );
}

const page = (title, links = []) => (
  <>
    <h1>{title}</h1>
    {links.map(([to, text]) => (
      <Link key={to} to={to}>{text}</Link>
    ))}
  </>
);

function renderAt(url) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route element={<Shell />}>
          <Route path="/" element={page('Accueil', [['/catalogue', 'Aller au catalogue']])} />
          <Route path="/catalogue" element={page('Catalogue', [['/catalogue?category=2', 'Filtrer'], ['/catalogue/9791099999042', 'Ouvrir le livre']])} />
          <Route path="/catalogue/:isbn" element={page('Livre')} />
          <Route path="/mon-espace/recommandations" element={page('Mes recommandations', [['/catalogue/9791099999042', 'Ouvrir le livre']])} />
          <Route path="/gestion/livres/nouveau" element={page('Ajouter un livre')} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const backLink = () => screen.queryByRole('link', { name: /^Retour :/ });

describe('Lien « Retour » en bas de page', () => {
  it('est placé dans le pied de page, après le contenu principal', () => {
    renderAt('/gestion/livres/nouveau');
    const footer = screen.getByRole('contentinfo');
    expect(footer.contains(backLink())).toBe(true);
    // Le pied de page suit le contenu dans l'ordre du document (et du clavier).
    expect(screen.getByRole('main').compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('ramène à la page appelante : recommandations → livre → recommandations', async () => {
    const user = userEvent.setup();
    renderAt('/mon-espace/recommandations');
    await user.click(screen.getByRole('link', { name: 'Ouvrir le livre' }));
    expect(backLink().textContent).toBe('← Retour : Mes recommandations');

    await user.click(backLink());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Mes recommandations');
  });

  it('retrouve le catalogue tel qu\'on l\'a laissé (filtre conservé)', async () => {
    const user = userEvent.setup();
    renderAt('/catalogue');
    await user.click(screen.getByRole('link', { name: 'Filtrer' }));
    await user.click(screen.getByRole('link', { name: 'Ouvrir le livre' }));
    await user.click(backLink());
    expect(screen.getByTestId('url').textContent).toBe('/catalogue?category=2');
  });

  it('arrivée directe : mène à la page parente', async () => {
    const user = userEvent.setup();
    renderAt('/catalogue/9791099999042');
    expect(backLink().getAttribute('href')).toBe('/catalogue');
    await user.click(backLink());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Catalogue');
  });

  it('n\'apparaît pas sur l\'accueil ouvert en premier, mais bien après un détour', async () => {
    const user = userEvent.setup();
    renderAt('/');
    expect(backLink()).toBeNull();
    expect(screen.queryByRole('contentinfo')).toBeNull();

    await user.click(screen.getByRole('link', { name: 'Aller au catalogue' }));
    expect(backLink().textContent).toBe('← Retour : Accueil');
  });
});
