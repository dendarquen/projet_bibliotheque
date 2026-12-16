// Lien « Retour » en bas de chaque page : de quelle page vient-on ?
//
// Comment : on note chaque page affichée (clé d'historique du routeur, chemin,
// position dans l'historique) et la page qui l'a précédée. Le lien ramène à
// cette page précédente, comme le bouton « Précédent » du navigateur ; si l'on
// est arrivé directement (favori, lien partagé, rechargement), il mène à la
// page « parente » logique (ex. formulaire de livre → liste des livres).
// Pourquoi ignorer les changements qui restent sur la même page (filtre ou
// pagination du catalogue) : « Retour » doit ramener à la page appelante, pas
// à l'état précédent du filtre.
// Sécurité : les adresses de retour viennent uniquement de cet historique
// interne ou de la liste fixe ci-dessous, jamais d'un paramètre de l'URL ; un
// lien forgé ne peut donc pas renvoyer vers un autre site.
// Confidentialité : tout reste en mémoire (rien dans le stockage du
// navigateur), et les libellés sont fixes : jamais le nom d'un client.

import { PATHS } from '../paths.js';

// Libellés et pages parentes. L'ordre compte : le premier motif qui
// correspond l'emporte (« nouveau » avant l'identifiant).
const PAGES = [
  { pattern: /^\/$/, label: 'Accueil', parent: null },
  { pattern: /^\/catalogue$/, label: 'Catalogue', parent: PATHS.home },
  { pattern: /^\/catalogue\/[^/]+$/, label: 'Fiche du livre', parent: PATHS.catalog },
  { pattern: /^\/connexion$/, label: 'Connexion', parent: PATHS.home },
  { pattern: /^\/mon-espace$/, label: 'Mon espace', parent: PATHS.home },
  { pattern: /^\/mon-espace\/recommandations$/, label: 'Mes recommandations', parent: PATHS.clientHome },
  { pattern: /^\/gestion$/, label: 'Gestion', parent: PATHS.home },
  { pattern: /^\/gestion\/livres$/, label: 'Livres', parent: PATHS.librarianHome },
  { pattern: /^\/gestion\/livres\/nouveau$/, label: 'Ajouter un livre', parent: PATHS.librarianBooks },
  { pattern: /^\/gestion\/livres\/[^/]+$/, label: 'Modifier un livre', parent: PATHS.librarianBooks },
  { pattern: /^\/gestion\/auteurs$/, label: 'Auteurs', parent: PATHS.librarianHome },
  { pattern: /^\/gestion\/categories$/, label: 'Catégories', parent: PATHS.librarianHome },
  { pattern: /^\/gestion\/clients$/, label: 'Clients', parent: PATHS.librarianHome },
  { pattern: /^\/gestion\/clients\/nouveau$/, label: 'Inscrire un client', parent: PATHS.librarianClients },
  { pattern: /^\/gestion\/clients\/[^/]+$/, label: 'Fiche du client', parent: PATHS.librarianClients },
  { pattern: /^\/gestion\/emprunts$/, label: 'Emprunts', parent: PATHS.librarianHome },
  { pattern: /^\/gestion\/emprunts\/nouveau$/, label: 'Enregistrer un emprunt', parent: PATHS.librarianLoans },
];

// « /gestion/ » et « /gestion » désignent la même page.
const normalize = (pathname) => (pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname);
const pageOf = (pathname) => PAGES.find((page) => page.pattern.test(normalize(pathname)));

// Page inconnue (404) : libellé neutre, et l'accueil comme page parente.
export const pageLabel = (pathname) => pageOf(pathname)?.label ?? 'Page précédente';
export const parentPath = (pathname) => {
  const page = pageOf(pathname);
  return page ? page.parent : PATHS.home;
};

export function createHistoryTracker() {
  return { entries: new Map(), currentKey: null };
}

// Note la page affichée. Appelée à chaque rendu : sans effet si la clé est déjà
// connue (re-rendu, ou retour arrière vers une page déjà vue).
// `navigationType` vient du routeur : PUSH (lien), REPLACE (redirection),
// POP (boutons Précédent/Suivant du navigateur).
export function recordLocation(tracker, { key, pathname, search = '' }, navigationType) {
  const known = tracker.entries.get(key);
  if (known) {
    tracker.currentKey = key;
    return known;
  }
  const current = tracker.currentKey ? tracker.entries.get(tracker.currentKey) : null;
  const href = pathname + search;
  let entry;
  if (!current) {
    // Première page de la visite : rien avant elle.
    entry = { pathname, href, index: 0, prev: null };
  } else if (navigationType === 'POP') {
    // Page atteinte par l'historique du navigateur mais jamais vue ici (après
    // un rechargement) : position inconnue, on se rabattra sur la page parente.
    entry = { pathname, href, index: null, prev: null };
  } else {
    // Une redirection REMPLACE la page courante : son prédécesseur est celui
    // de la page remplacée. On remonte ensuite tant qu'on reste sur la même page.
    let candidate = navigationType === 'REPLACE' ? current.prev : tracker.currentKey;
    while (candidate && tracker.entries.get(candidate).pathname === pathname) {
      candidate = tracker.entries.get(candidate).prev;
    }
    const step = navigationType === 'REPLACE' ? 0 : 1;
    entry = { pathname, href, index: current.index === null ? null : current.index + step, prev: candidate };
  }
  tracker.entries.set(key, entry);
  tracker.currentKey = key;
  return entry;
}

// Destination du lien « Retour » pour la page `key`, ou null (accueil ouvert
// en premier : il n'y a rien avant). `delta` : nombre de pas à reculer dans
// l'historique ; null quand il faut plutôt suivre le lien (page parente).
export function backTarget(tracker, key) {
  const entry = tracker.entries.get(key);
  if (!entry) return null;
  if (entry.prev) {
    const target = tracker.entries.get(entry.prev);
    const delta = entry.index !== null && target.index !== null ? target.index - entry.index : null;
    return { href: target.href, label: pageLabel(target.pathname), delta: delta < 0 ? delta : null };
  }
  const parent = parentPath(entry.pathname);
  return parent === null ? null : { href: parent, label: pageLabel(parent), delta: null };
}
