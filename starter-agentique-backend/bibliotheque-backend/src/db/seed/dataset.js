// Jeu de données EXCLUSIVEMENT FICTIF du générateur (`npm run db:seed`).
//
// Pourquoi un jeu écrit à la main plutôt que tiré au hasard : chaque cas exigé
// par le jalon 2 doit exister à coup sûr, et à chaque exécution (reproductible).
// Ces données servent aux démonstrations et aux tests ; toute personne, adresse,
// titre et numéro ci-dessous est inventé. Les e-mails utilisent le domaine
// réservé « example.test », qui ne peut appartenir à personne.
//
// Les dates sont RELATIVES au jour de génération (« il y a N jours ») : sinon
// les emprunts « en cours » vieilliraient, et le quota de recommandations sur
// 24 h glissantes ne serait plus jamais atteint quelques jours plus tard.
//
// Scénarios couverts (repérés par SCÉNARIO dans les commentaires) :
//   - exemplaire disponible / exemplaire emprunté ;
//   - livre dont toutes les copies sont sorties, livre sans exemplaire, livre retiré ;
//   - historique de prêts clôturés ;
//   - client sans aucun historique ;
//   - suggestions liées à plusieurs livres ;
//   - quota de recommandations partiellement, puis totalement consommé.

export const CATEGORIES = ['Roman', 'Policier', 'Science-fiction', 'Histoire', 'Jeunesse', 'Sciences'];

// Clé = identifiant interne au jeu de données (pas une donnée stockée).
export const AUTHORS = {
  martel: { nom: 'Martel', prenom: 'Léonie' },
  dubrac: { nom: 'Dubrac', prenom: 'Armand' },
  ventura: { nom: 'Ventura', prenom: 'Sofia' },
  keller: { nom: 'Keller', prenom: 'Jonas' },
  aubin: { nom: 'Aubin', prenom: 'Margaux' },
  nkemba: { nom: 'Nkemba', prenom: 'Yannick' },
  rossel: { nom: 'Rossel', prenom: 'Inès' },
  havel: { nom: 'Havel', prenom: 'Tobias' },
  lemaire: { nom: 'Lemaire', prenom: 'Odile' },
  sarraf: { nom: 'Sarraf', prenom: 'Nadim' },
  verbeke: { nom: 'Verbeke', prenom: 'Lotte' },
  quintin: { nom: 'Quintin', prenom: 'Basile' },
};

// copies : nombre d'exemplaires. Les ISBN sont calculés à partir de `n`
// (voir isbnFor) pour être valides (clé de contrôle correcte) et uniques.
export const BOOKS = [
  { n: 1, titre: 'Les Jardins de brume', categorie: 'Roman', auteurs: ['martel'], copies: 3 },
  { n: 2, titre: 'Le Dernier Passage du phare', categorie: 'Roman', auteurs: ['martel', 'aubin'], copies: 1 },
  { n: 3, titre: 'Une saison à Valdorne', categorie: 'Roman', auteurs: ['aubin'], copies: 2 },
  { n: 4, titre: "L'Horloger de minuit", categorie: 'Policier', auteurs: ['dubrac'], copies: 2 },
  { n: 5, titre: 'Trois Cafés pour un alibi', categorie: 'Policier', auteurs: ['dubrac'], copies: 1 },
  { n: 6, titre: 'Le Quai des silences', categorie: 'Policier', auteurs: ['rossel'], copies: 2 },
  { n: 7, titre: "Les Orbites d'Héliade", categorie: 'Science-fiction', auteurs: ['ventura'], copies: 2 },
  { n: 8, titre: 'Mémoire des machines', categorie: 'Science-fiction', auteurs: ['ventura', 'keller'], copies: 1 },
  { n: 9, titre: 'La Cité sous la glace', categorie: 'Science-fiction', auteurs: ['keller'], copies: 0 },
  { n: 10, titre: 'Les Routes du sel', categorie: 'Histoire', auteurs: ['nkemba'], copies: 2 },
  { n: 11, titre: 'Chroniques du canal oublié', categorie: 'Histoire', auteurs: ['havel'], copies: 1 },
  { n: 12, titre: 'Le Siècle des cartographes', categorie: 'Histoire', auteurs: ['havel', 'nkemba'], copies: 2 },
  { n: 13, titre: 'Pipo et la lune rousse', categorie: 'Jeunesse', auteurs: ['lemaire'], copies: 3 },
  { n: 14, titre: 'Le Club des cabanes', categorie: 'Jeunesse', auteurs: ['lemaire'], copies: 2 },
  { n: 15, titre: 'Mina veut voler', categorie: 'Jeunesse', auteurs: ['verbeke'], copies: 1 },
  { n: 16, titre: 'Petite Histoire des nombres', categorie: 'Sciences', auteurs: ['sarraf'], copies: 2 },
  { n: 17, titre: 'Le Vivant en dix énigmes', categorie: 'Sciences', auteurs: ['quintin'], copies: 1 },
  { n: 18, titre: 'Pourquoi le ciel est bleu', categorie: 'Sciences', auteurs: ['sarraf', 'quintin'], copies: 2 },
  // SCÉNARIO livre retiré : il a un historique de prêt, il est retiré APRÈS
  // la création de ses emprunts (une copie de livre retiré ne peut plus sortir).
  { n: 19, titre: 'Atlas des vents anciens', categorie: 'Histoire', auteurs: ['nkemba'], copies: 1, retire: true },
  { n: 20, titre: 'Le Bal des automates', categorie: 'Roman', auteurs: ['rossel', 'keller'], copies: 2 },
];

// Numéros nationaux FICTIFS : ils commencent par « 99 », ce qui donne un mois
// de naissance impossible ; ils ne peuvent donc correspondre à aucune personne.
// Leur clé de contrôle (deux derniers chiffres, modulo 97) est néanmoins
// correcte : l'API la vérifie (jalon 5), et la recherche d'un client par numéro
// national doit fonctionner sur ces données de démonstration.
export const CLIENTS = {
  alice: {
    nom: 'Fictive', prenom: 'Alice', numeroNational: '99.13.01-001.05',
    rue: 'Rue des Tilleuls', numero: '12', codePostal: '1000', commune: 'Bruxelles',
    email: 'alice.fictive@example.test',
  },
  bruno: {
    nom: 'Imaginaire', prenom: 'Bruno', numeroNational: '99.13.02-002.71',
    rue: 'Avenue du Parc', numero: '5B', codePostal: '4000', commune: 'Liège',
    email: 'bruno.imaginaire@example.test',
  },
  // SCÉNARIO client sans historique : ni emprunt ni suggestion.
  chloe: {
    nom: 'Exemple', prenom: 'Chloé', numeroNational: '99.13.03-003.40',
    rue: 'Chaussée de la Gare', numero: '210', codePostal: '5000', commune: 'Namur',
    email: 'chloe.exemple@example.test',
  },
  david: {
    nom: 'Test', prenom: 'David', numeroNational: '99.13.04-004.09',
    rue: 'Place du Marché', numero: '3', codePostal: '7000', commune: 'Mons',
    email: 'david.test@example.test',
  },
  emma: {
    nom: 'Démo', prenom: 'Emma', numeroNational: '99.13.05-005.75',
    rue: 'Rue du Moulin', numero: '48', codePostal: '1300', commune: 'Wavre',
    email: 'emma.demo@example.test',
  },
};

export const LIBRARIAN_EMAIL = 'bibliothecaire@example.test';

// Emprunts. daysAgo : date d'emprunt ; returnedDaysAgo : date de retour (absent
// = prêt EN COURS). copy : numéro d'exemplaire du livre `book` (champ n).
export const LOANS = [
  // SCÉNARIO historique de prêts clôturés (Alice, Bruno, Emma).
  { key: 'alice-1', client: 'alice', daysAgo: 60, items: [{ book: 1, copy: 1, returnedDaysAgo: 45 }, { book: 4, copy: 1, returnedDaysAgo: 45 }] },
  { key: 'alice-2', client: 'alice', daysAgo: 30, items: [{ book: 7, copy: 1, returnedDaysAgo: 20 }] },
  { key: 'bruno-1', client: 'bruno', daysAgo: 40, items: [{ book: 10, copy: 1, returnedDaysAgo: 30 }, { book: 12, copy: 1, returnedDaysAgo: 30 }] },
  { key: 'emma-1', client: 'emma', daysAgo: 90, items: [{ book: 13, copy: 1, returnedDaysAgo: 80 }, { book: 16, copy: 1, returnedDaysAgo: 80 }] },
  // Historique du livre retiré (n° 19), prêt clôturé avant son retrait.
  { key: 'emma-2', client: 'emma', daysAgo: 70, items: [{ book: 19, copy: 1, returnedDaysAgo: 60 }] },
  // SCÉNARIO exemplaire emprunté alors que d'autres copies restent disponibles
  // (livre n° 1 : copie 1 sortie, copies 2 et 3 disponibles).
  { key: 'alice-3', client: 'alice', daysAgo: 5, items: [{ book: 1, copy: 1 }] },
  // SCÉNARIO livre totalement indisponible : sa seule copie est sortie (n° 2),
  // et toutes les copies du n° 4 sont sorties (une par Bruno, une par David).
  { key: 'bruno-2', client: 'bruno', daysAgo: 3, items: [{ book: 2, copy: 1 }, { book: 4, copy: 1 }] },
  { key: 'david-1', client: 'david', daysAgo: 2, items: [{ book: 4, copy: 2 }, { book: 8, copy: 1 }] },
];

// Suggestions. hoursAgo : ancienneté de la demande ; attempt : numéro de la
// demande dans la fenêtre de 24 h (nombre_demande_suggestion) ; books : livres
// proposés (SCÉNARIO plusieurs livres par suggestion).
export const SUGGESTIONS = [
  // SCÉNARIO quota totalement consommé : 3 demandes d'Alice dans les 24 h.
  { client: 'alice', hoursAgo: 20, attempt: 1, books: [3, 20, 6] },
  { client: 'alice', hoursAgo: 8, attempt: 2, books: [5, 11] },
  { client: 'alice', hoursAgo: 1, attempt: 3, books: [18, 17, 14] },
  // SCÉNARIO quota partiellement consommé : 1 demande de Bruno dans les 24 h
  // (2 restantes) ; sa demande d'il y a 3 jours est hors fenêtre.
  { client: 'bruno', hoursAgo: 72, attempt: 1, books: [11, 19] },
  { client: 'bruno', hoursAgo: 4, attempt: 1, books: [16, 10, 9] },
];

// ISBN-13 valide et unique pour le livre n : préfixe « 979-10-99999 » suivi de
// n sur deux chiffres, puis la clé de contrôle EAN-13. Pourquoi des ISBN
// valides : la validation de la clé de contrôle (jalon 4) ne doit pas rejeter
// les données de démonstration.
export function isbnFor(n) {
  const body = `9791099999${String(n).padStart(2, '0')}`;
  const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}
