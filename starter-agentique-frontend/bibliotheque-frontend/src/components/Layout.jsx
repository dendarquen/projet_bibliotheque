// Gabarit commun à tous les écrans : en-tête, navigation, contenu.
// Pourquoi des balises sémantiques (header, nav, main) : les lecteurs d'écran
// s'en servent pour sauter directement au contenu ou à la navigation
// (accessibilité, docs/rules/development.md).
// <Outlet /> affiche l'écran correspondant à l'URL courante, protégé par
// l'Error Boundary : une page qui plante n'emporte pas l'en-tête avec elle.
// Pourquoi key={pathname} : changer de page remet l'Error Boundary à zéro, sinon
// le message d'erreur resterait affiché partout.

import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { ROLES } from '../auth/roles.js';
import { PATHS } from '../paths.js';
import { ErrorBoundary } from './ErrorBoundary.jsx';
import { ErrorMessage } from './ErrorMessage.jsx';

function AccountArea() {
  const { status, user, signOut } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState(null);

  // Pendant la vérification de session, rien : éviter d'afficher brièvement
  // « Connexion » à un utilisateur déjà connecté.
  if (status === 'loading') return null;
  if (status !== 'authenticated') {
    return (
      <NavLink to={PATHS.login} className="site-link">
        Connexion
      </NavLink>
    );
  }

  async function handleLogout() {
    setError(null);
    try {
      await signOut();
      navigate(PATHS.home, { replace: true });
    } catch {
      setError('La déconnexion a échoué, veuillez réessayer.');
    }
  }

  return (
    <div className="account-area">
      {user.firstName && <span>Bonjour {user.firstName}</span>}
      <button type="button" onClick={handleLogout}>
        Se déconnecter
      </button>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </div>
  );
}

export function Layout() {
  const { status, user } = useAuth();
  const { pathname } = useLocation();
  const role = status === 'authenticated' ? user.role : null;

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
          {role === ROLES.client && (
            <NavLink to={PATHS.clientHome} className="site-link">
              Mon espace
            </NavLink>
          )}
          {role === ROLES.librarian && (
            <NavLink to={PATHS.librarianHome} className="site-link">
              Gestion
            </NavLink>
          )}
          <AccountArea />
        </nav>
      </header>
      <main className="site-main">
        <ErrorBoundary key={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
    </>
  );
}
