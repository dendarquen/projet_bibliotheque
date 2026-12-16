// Chemins de navigation de l'application.
//
// Convention : chaque écran a son chemin déclaré ici, et seulement ici ; liens
// et routes l'importent. Pourquoi : renommer un chemin ne casse aucun lien
// oublié dans un coin de l'interface.
// Les espaces /mon-espace (client) et /gestion (bibliothécaire) sont protégés
// par rôle (RequireRole). Une garde de route n'est qu'un confort : l'API reste
// seule juge des droits.

export const PATHS = Object.freeze({
  home: '/',
  // Public, comme la consultation du catalogue côté API.
  catalog: '/catalogue',
  login: '/connexion',
  clientHome: '/mon-espace',
  clientRecommendations: '/mon-espace/recommandations',
  librarianHome: '/gestion',
  librarianBooks: '/gestion/livres',
  librarianNewBook: '/gestion/livres/nouveau',
  librarianAuthors: '/gestion/auteurs',
  librarianCategories: '/gestion/categories',
  librarianClients: '/gestion/clients',
  librarianNewClient: '/gestion/clients/nouveau',
  librarianLoans: '/gestion/emprunts',
  librarianNewLoan: '/gestion/emprunts/nouveau',
});

// Chemins avec paramètre. Pourquoi encodeURIComponent : un identifiant
// contenant « / » ou « ? » ne doit pas changer la page visée.
// Fiche publique d'un auteur, rangée sous le catalogue (fil d'Ariane :
// Accueil › Catalogue › Fiche de l'auteur).
export const authorPath = (id) => `${PATHS.catalog}/auteurs/${encodeURIComponent(id)}`;
export const bookPath = (isbn) => `${PATHS.catalog}/${encodeURIComponent(isbn)}`;
export const librarianBookPath = (isbn) => `${PATHS.librarianBooks}/${encodeURIComponent(isbn)}`;
export const librarianClientPath = (id) => `${PATHS.librarianClients}/${encodeURIComponent(id)}`;
