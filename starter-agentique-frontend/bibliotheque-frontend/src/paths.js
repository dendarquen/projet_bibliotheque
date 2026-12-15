// Chemins de navigation de l'application.
//
// Convention : chaque écran a son chemin déclaré ici, et seulement ici ; liens
// et routes l'importent. Pourquoi : renommer un chemin ne casse aucun lien
// oublié dans un coin de l'interface.
// Espaces prévus par les jalons suivants : /connexion (jalon 3),
// /mon-espace/... pour le client, /gestion/... pour le
// bibliothécaire, protégés par rôle. Une garde de route n'est qu'un confort :
// l'API reste seule juge des droits.

export const PATHS = Object.freeze({
  home: '/',
  // Public, comme la consultation du catalogue côté API.
  catalog: '/catalogue',
});
