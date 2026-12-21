// Fil d'Ariane : place de la page dans l'arborescence du site.
//
// Comment : chaque page connaît son libellé et sa page parente ; on remonte de
// parent en parent jusqu'à l'accueil, puis on renverse la chaîne
// (Accueil › Gestion › Livres › Modifier un livre).
// Pourquoi une liste fixe plutôt que le parcours de l'utilisateur : un fil
// d'Ariane montre OÙ l'on est dans le site, pas d'où l'on vient (décision du
// 2026-12-16 ; le bouton « Précédent » du navigateur couvre le parcours).
// Sécurité : les chemins viennent uniquement de cette liste, jamais de l'URL ;
// un lien forgé ne peut donc pas faire apparaître un lien vers un autre site.
// Confidentialité : libellés fixes, jamais le nom d'un client ou d'un livre.

import { PATHS } from '../paths.js';

// L'ordre compte : le premier motif qui correspond l'emporte (« nouveau »
// avant l'identifiant).
const PAGES = [
  { pattern: /^\/$/, label: 'Accueil', parent: null },
  { pattern: /^\/catalogue$/, label: 'Catalogue', parent: PATHS.home },
  { pattern: /^\/catalogue\/[^/]+$/, label: 'Fiche du livre', parent: PATHS.catalog },
  { pattern: /^\/catalogue\/auteurs\/[^/]+$/, label: "Fiche de l'auteur", parent: PATHS.catalog },
  { pattern: /^\/connexion$/, label: 'Connexion', parent: PATHS.home },
  { pattern: /^\/mon-mot-de-passe$/, label: 'Mon mot de passe', parent: PATHS.home },
  { pattern: /^\/double-authentification$/, label: 'Double authentification', parent: PATHS.home },
  { pattern: /^\/mon-espace$/, label: 'Mon espace', parent: PATHS.home },
  { pattern: /^\/mon-espace\/recommandations$/, label: 'Mes recommandations', parent: PATHS.clientHome },
  { pattern: /^\/mon-espace\/souhaits$/, label: 'Ma liste de souhaits', parent: PATHS.clientHome },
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
  { pattern: /^\/gestion\/souhaits$/, label: 'Listes de souhaits', parent: PATHS.librarianHome },
];

// « /gestion/ » et « /gestion » désignent la même page.
const normalize = (pathname) => (pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname);
const pageOf = (pathname) => PAGES.find((page) => page.pattern.test(normalize(pathname)));

// Vrai si le chemin est une page connue du site. Sert à vérifier toute valeur
// relue côté navigateur avant de s'en servir (on ne lui fait pas confiance).
export const isKnownPage = (pathname) => typeof pathname === 'string' && Boolean(pageOf(pathname));

// Adresse inconnue : « Page introuvable », rattachée à l'accueil.
export const pageLabel = (pathname) => pageOf(pathname)?.label ?? 'Page introuvable';
export const parentPath = (pathname) => {
  const page = pageOf(pathname);
  return page ? page.parent : PATHS.home;
};

// Chaîne de l'accueil jusqu'à la page courante : [{ path, label }, …].
// Garde-fou : au plus 10 niveaux, au cas où la liste contiendrait un jour une
// boucle par erreur (la page ne doit jamais se bloquer).
export function breadcrumbTrail(pathname) {
  const trail = [];
  let path = normalize(pathname);
  while (path !== null && trail.length < 10) {
    trail.unshift({ path, label: pageLabel(path) });
    path = parentPath(path);
  }
  return trail;
}
