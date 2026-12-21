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

// Vrai si `path` est `space` lui-même ou une page sous `space`.
// Pourquoi ne pas se contenter de startsWith : « /gestionnaire » commence par
// « /gestion » sans en faire partie.
function isInSpace(path, space) {
  if (!path.startsWith(space)) return false;
  return path.length === space.length || ['/', '?', '#'].includes(path.charAt(space.length));
}

// Le rôle peut-il afficher cette page ? Mêmes espaces réservés que les gardes
// RequireRole d'App.jsx ; le reste du site est public.
// Pourquoi : après une session terminée sans déconnexion, la page retenue peut
// appartenir à l'autre rôle (un client ne doit pas atterrir sur « Accès refusé »
// d'une page du bibliothécaire).
export function canVisit(path, role) {
  if (isInSpace(path, PATHS.librarianHome)) return role === ROLES.librarian;
  if (isInSpace(path, PATHS.clientHome)) return role === ROLES.client;
  // Double authentification : réservée au bibliothécaire (audit OWASP, 7.2).
  if (isInSpace(path, PATHS.mfaSetup)) return role === ROLES.librarian;
  return true;
}

// Destination après connexion : la page demandée avant la redirection, si et
// seulement si c'est un chemin interne permis à ce rôle. Pourquoi le contrôle
// « interne » : une destination non vérifiée (« //site-pirate.example »,
// « https://… ») ferait de la page de connexion un tremplin vers un site
// d'hameçonnage (redirection ouverte).
export function safeRedirectTarget(from, role) {
  const isInternalPath =
    typeof from === 'string' &&
    from.startsWith('/') &&
    !from.startsWith('//') &&
    !from.startsWith('/\\') &&
    !from.startsWith(PATHS.login);
  return isInternalPath && canVisit(from, role) ? from : homeFor(role);
}
