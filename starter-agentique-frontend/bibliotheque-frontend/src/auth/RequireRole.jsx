// Garde de route par rôle.
//
// Comment : pendant la vérification de session, un message de chargement ;
// sans session, redirection vers /connexion en mémorisant la page demandée ;
// avec un autre rôle, un message d'accès refusé.
// Pourquoi ce n'est qu'un confort : un attaquant peut appeler l'API sans passer
// par l'interface ; c'est l'API (requireAuth, requireRole) qui protège les
// données. La garde évite seulement d'afficher un écran inutilisable.

import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { PATHS } from '../paths.js';
import { useAuth } from './AuthContext.jsx';

export function RequireRole({ roles, children }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <p role="status">Vérification de la session…</p>;
  }
  if (status !== 'authenticated') {
    return <Navigate to={PATHS.login} replace state={{ from: location.pathname + location.search }} />;
  }
  // Mot de passe provisoire : aucun écran protégé avant d'avoir choisi le sien
  // (l'API refuserait de toute façon chaque appel : 403 PASSWORD_CHANGE_REQUIRED).
  if (user.mustChangePassword) {
    return <Navigate to={PATHS.changePassword} replace />;
  }
  // Bibliothécaire sans double authentification : l'activer d'abord (l'API
  // refuserait chaque appel de gestion : 403 MFA_SETUP_REQUIRED).
  if (user.mfaSetupRequired) {
    return <Navigate to={PATHS.mfaSetup} replace />;
  }
  if (!roles.includes(user.role)) {
    return (
      <section>
        <h1>Accès refusé</h1>
        <p>Cette page n'est pas accessible avec votre compte.</p>
      </section>
    );
  }
  return children ?? <Outlet />;
}
