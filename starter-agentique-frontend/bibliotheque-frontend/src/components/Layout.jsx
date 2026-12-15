// Gabarit commun à tous les écrans : en-tête, navigation, contenu.
// Pourquoi des balises sémantiques (header, nav, main) : les lecteurs d'écran
// s'en servent pour sauter directement au contenu ou à la navigation
// (accessibilité, docs/rules/development.md).
// <Outlet /> affiche l'écran correspondant à l'URL courante.

import { Link, NavLink, Outlet } from 'react-router-dom';
import { PATHS } from '../paths.js';

export function Layout() {
  return (
    <>
      <header className="site-header">
        <nav aria-label="Navigation principale">
          <Link to={PATHS.home} className="site-title">
            Bibliothèque
          </Link>
          {/* NavLink ajoute aria-current="page" au lien actif : le lecteur
              d'écran annonce la rubrique où l'on se trouve. */}
          <NavLink to={PATHS.catalog} className="site-link">
            Catalogue
          </NavLink>
        </nav>
      </header>
      <main className="site-main">
        <Outlet />
      </main>
    </>
  );
}
