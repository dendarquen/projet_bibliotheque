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
  librarianHome: '/gestion',
});
