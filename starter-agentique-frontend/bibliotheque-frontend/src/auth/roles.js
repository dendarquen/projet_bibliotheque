// Rôles et redirections après connexion.
//
// Pourquoi centraliser : la page de connexion, la garde de route et l'en-tête
// doivent tous s'accorder sur « où va un client, où va un bibliothécaire ».

import { PATHS } from '../paths.js';

export const ROLES = Object.freeze({ client: 'client', librarian: 'bibliothecaire' });

// Accueil propre à chaque rôle ; rôle inconnu → accueil public (refus par défaut).
export function homeFor(role) {
  if (role === ROLES.client) return PATHS.clientHome;
  if (role === ROLES.librarian) return PATHS.librarianHome;
  return PATHS.home;
}

// Destination après connexion : la page demandée avant la redirection, si et
// seulement si c'est un chemin interne. Pourquoi ce contrôle : une destination
// non vérifiée (« //site-pirate.example », « https://… ») ferait de la page de
// connexion un tremplin vers un site d'hameçonnage (redirection ouverte).
export function safeRedirectTarget(from, role) {
  const isInternalPath =
    typeof from === 'string' &&
    from.startsWith('/') &&
    !from.startsWith('//') &&
    !from.startsWith('/\\') &&
    !from.startsWith(PATHS.login);
  return isInternalPath ? from : homeFor(role);
}
