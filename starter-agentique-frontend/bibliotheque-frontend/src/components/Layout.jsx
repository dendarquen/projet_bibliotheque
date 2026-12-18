// Gabarit commun à tous les écrans : en-tête, navigation, contenu.
// Pourquoi des balises sémantiques (header, nav, main) : les lecteurs d'écran
// s'en servent pour sauter directement au contenu ou à la navigation
// (accessibilité, docs/rules/development.md).
// <Outlet /> affiche l'écran correspondant à l'URL courante, protégé par
// l'Error Boundary : une page qui plante n'emporte pas l'en-tête avec elle.
// Pourquoi key={pathname} : changer de page remet l'Error Boundary à zéro, sinon
// le message d'erreur resterait affiché partout.
// Accessibilité (jalon 7) : lien d'évitement « Aller au contenu », titre de
// l'onglet mis à jour et focus placé sur le contenu à chaque changement de
// page. Pourquoi : dans une application monopage, le navigateur ne recharge
// rien ; sans cela, un lecteur d'écran n'annonce pas la nouvelle page et le
// focus clavier reste sur le lien cliqué.
// Lien « Retour : <page appelante> » (BackLink) et fil d'Ariane sous le menu.
// Pourquoi hors de <main> : le lien d'évitement « Aller au contenu » les saute,
// comme le reste de la navigation.

import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { BackLink } from './BackLink.jsx';
import { Breadcrumb } from './Breadcrumb.jsx';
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
  const mainRef = useRef(null);
  const isFirstPage = useRef(true);

  useEffect(() => {
    // Attendre l'affichage de la nouvelle page pour lire son titre <h1>.
    const frame = requestAnimationFrame(() => {
      const heading = mainRef.current?.querySelector('h1');
      document.title = heading?.textContent ? `${heading.textContent} — Bibliothèque` : 'Bibliothèque';
      // Pas de déplacement du focus au premier affichage : l'utilisateur
      // commence normalement en haut de la page.
      if (isFirstPage.current) {
        isFirstPage.current = false;
        return;
      }
      mainRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  return (
    <>
      {/* Premier élément atteint au clavier : évite de parcourir toute la
          navigation à chaque page (WCAG 2.4.1). */}
      <a href="#contenu" className="skip-link">
        Aller au contenu
      </a>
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
      {/* Retour vers la page appelante, puis place de la page dans le site. */}
      <div className="page-nav">
        <BackLink />
        <Breadcrumb />
      </div>
      {/* tabIndex={-1} : focalisable par le code (changement de page, lien
          d'évitement) sans devenir un arrêt de la touche Tab. */}
      <main className="site-main" id="contenu" tabIndex={-1} ref={mainRef}>
        <ErrorBoundary key={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
    </>
  );
}
