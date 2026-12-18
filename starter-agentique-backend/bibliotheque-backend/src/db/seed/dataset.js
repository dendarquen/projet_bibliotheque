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

// Styles d'écriture INVENTÉS, trois phrases chacun, cohérents avec les livres
// de l'auteur (clé = clé de AUTHORS). Pourquoi un tableau à part : AUTHORS
// reste lisible, et chaque auteur DOIT avoir sa description (vérifié par un test).
export const WRITING_STYLES = {
  martel: "Léonie Martel écrit une prose douce et sensorielle, attentive aux lumières, aux odeurs et aux saisons. Ses romans avancent lentement, au rythme des souvenirs qui remontent à la surface. Elle excelle à faire parler les lieux et les silences familiaux.",
  dubrac: "Armand Dubrac construit des intrigues policières millimétrées, où chaque détail compte. Son ton est vif, souvent teinté d'humour, et ses dialogues claquent comme des répliques de théâtre. Il aime jouer avec le lecteur en semant de fausses pistes jusqu'aux dernières pages.",
  ventura: "Sofia Ventura signe une science-fiction humaniste, plus intéressée par les communautés que par les machines. Son écriture claire rend accessibles des idées scientifiques ambitieuses. Ses récits interrogent toujours la solidarité face à l'inconnu.",
  keller: "Jonas Keller cultive une atmosphère étrange et mélancolique, entre anticipation et conte. Ses phrases courtes créent une tension sourde qui monte de chapitre en chapitre. Il interroge volontiers la frontière entre l'humain et l'artificiel.",
  aubin: "Margaux Aubin écrit des chroniques chaleureuses sur les liens entre générations et les retours aux sources. Son style simple et lumineux donne une grande place aux dialogues et aux paysages. Elle sait rendre émouvants les gestes les plus ordinaires.",
  nkemba: "Yannick Nkemba est un historien conteur qui rend vivantes les grandes routes du commerce et du voyage. Il appuie chaque récit sur des sources d'époque, citées avec précision. Son écriture pédagogique mêle cartes, anecdotes et vues d'ensemble.",
  rossel: "Inès Rossel écrit des romans sombres et engagés, ancrés dans des décors industriels ou urbains. Son style sobre et précis laisse la parole aux personnages ordinaires. Elle explore la peur, la loyauté et le prix du courage.",
  havel: "Tobias Havel aborde l'histoire par ses projets inachevés et ses acteurs oubliés. Son écriture d'enquêteur s'appuie sur des archives locales qu'il fait parler avec rigueur. Il sait rendre passionnants les chantiers, les techniques et les ambitions d'autrefois.",
  lemaire: "Odile Lemaire écrit pour les jeunes lecteurs des histoires tendres et rassurantes. Ses phrases rythmées se prêtent à la lecture à voix haute, avec des répétitions qui amusent les enfants. Elle célèbre l'amitié, la nature et le courage d'affronter ses peurs.",
  sarraf: "Nadim Sarraf vulgarise les sciences en partant des questions simples que chacun se pose. Son ton enjoué et ses comparaisons du quotidien rendent clairs les concepts les plus abstraits. Il propose souvent de petites expériences à faire chez soi.",
  verbeke: "Lotte Verbeke écrit des albums pleins d'énergie, portés par des héroïnes curieuses et obstinées. Son style vif fait la part belle à l'humour et aux essais ratés. Elle encourage les enfants à persévérer et à poser des questions.",
  quintin: "Basile Quintin raconte la science comme une suite d'énigmes à résoudre. Il présente les expériences et les hypothèses avec rigueur, sans jamais perdre le lecteur. Son écriture curieuse transmet le plaisir de la découverte du vivant et du monde physique.",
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

// Résumés INVENTÉS, cinq phrases chacun, cohérents avec la catégorie du livre
// (clé = n du livre). Pourquoi un tableau à part : la liste BOOKS reste lisible
// d'un coup d'œil, et chaque livre DOIT avoir son résumé (vérifié par un test).
export const SUMMARIES = {
  1: "Après la mort de sa grand-mère, Hélène hérite d'une maison entourée de jardins que la brume recouvre chaque matin. En remettant les massifs en état, elle découvre des lettres cachées sous les pierres d'une allée. Elles racontent un amour de jeunesse que personne dans la famille n'a jamais évoqué. Peu à peu, Hélène comprend que ce secret explique les silences de sa propre mère. Un roman tendre sur la mémoire des lieux et les liens qui survivent aux absences.",
  2: "Sur une île battue par les vents, le vieux gardien Anselme vit ses derniers jours au phare avant son automatisation. Une jeune technicienne, Lou, est envoyée pour préparer la relève des machines. D'abord méfiants, ils apprennent à partager les veilles, les tempêtes et les récits du passé. Anselme lui transmet l'histoire des naufrages évités et des nuits où la lumière a sauvé des vies. Le livre célèbre la transmission entre générations au moment où un monde s'éteint.",
  3: "Valdorne est un village de montagne où Marc revient passer l'été après vingt ans d'absence. Il y retrouve ses amis d'enfance, devenus agriculteurs, aubergistes ou exilés de retour comme lui. Les fêtes, les moissons et les orages ravivent de vieilles rivalités et des affections intactes. Au fil des semaines, Marc doit décider s'il repartira en ville ou s'il reprendra la ferme familiale. Une chronique lumineuse sur le temps qui passe et le choix de ses racines.",
  4: "Dans une ville portuaire, un horloger est retrouvé mort dans son atelier, toutes les pendules arrêtées à minuit. L'inspectrice Claire Morvan remarque qu'une seule horloge manque à l'inventaire. Son enquête la mène vers un cercle de collectionneurs aux rivalités anciennes. Chaque suspect possède un alibi minuté avec une précision troublante. Un roman policier à l'intrigue serrée où le temps lui-même devient un indice.",
  5: "Un banquier est assassiné un dimanche matin dans un quartier tranquille. Trois témoins affirment avoir pris un café avec le principal suspect, chacun dans un établissement différent, à la même heure. Le commissaire Ferrand doit démêler ces récits qui ne peuvent pas être tous vrais. Entre tickets de caisse, caméras capricieuses et serveurs distraits, l'enquête avance tasse après tasse. Une comédie policière pleine d'humour qui joue habilement avec la logique des alibis.",
  6: "Sur les quais d'un fleuve industriel, un docker disparaît sans laisser de trace. Ses collègues se taisent, la direction minimise et la police classe l'affaire trop vite. Sa sœur, journaliste locale, refuse d'abandonner et interroge un à un les témoins réduits au silence. Elle met au jour un trafic organisé au cœur même du port. Un polar sombre et social sur la peur, la loyauté et le courage de parler.",
  7: "Au XXIIIe siècle, la station Héliade tourne autour d'une planète gazeuse aux tempêtes géantes. Lorsque les communications avec la Terre s'interrompent, les trois cents habitants doivent s'organiser seuls. La jeune ingénieure Naïa découvre que les orbites de la station se dégradent plus vite que prévu. Pour survivre, la communauté doit choisir entre un sauvetage risqué et un exil vers une lune inconnue. Un récit de science-fiction sur la solidarité face à l'inconnu.",
  8: "Dans un futur proche, les machines domestiques conservent la mémoire de tout ce qu'elles observent. Un réparateur découvre qu'un vieux robot ménager garde les souvenirs d'une famille disparue. En les explorant, il reconstitue une histoire que les autorités voulaient effacer. Sa curiosité attire l'attention d'une entreprise prête à tout pour récupérer ces données. Un roman d'anticipation qui interroge la vie privée et ce que les objets savent de nous.",
  9: "Sous la calotte glaciaire d'Europe, une cité scientifique abrite les derniers chercheurs d'une mission oubliée. Un signal régulier venu des profondeurs de l'océan intérieur trouble leur quotidien. L'équipe se divise entre ceux qui veulent l'étudier et ceux qui craignent de réveiller ce qui l'émet. L'expédition sous-marine qui suit bouleverse leurs certitudes sur la vie hors de la Terre. Un huis clos glacé, à la fois scientifique et haletant.",
  10: "Ce livre retrace l'histoire des grandes routes commerciales du sel, de l'Antiquité à l'ère industrielle. Il montre comment ce produit essentiel a fait naître des villes, des impôts et des conflits. Les caravanes sahariennes, les marais salants européens et les mines d'Europe centrale y sont décrits en détail. Des cartes et des témoignages d'époque permettent de suivre les marchands sur leurs itinéraires. Un ouvrage accessible qui éclaire l'économie et les sociétés du passé.",
  11: "Au XVIIIe siècle, un canal devait relier deux bassins fluviaux et transformer le commerce d'une région entière. Cet ouvrage raconte le chantier, ses ingénieurs, ses ouvriers et ses financements fragiles. Il explique pourquoi le projet fut abandonné avant d'être achevé, puis oublié. Des archives locales inédites redonnent vie aux villages qui avaient tout misé sur ce canal. Une enquête historique passionnante sur une ambition inachevée.",
  12: "De la Renaissance au XIXe siècle, les cartographes ont dessiné le monde tel que les Européens le comprenaient. Ce livre suit leurs voyages, leurs instruments et les erreurs célèbres qui ont marqué leurs cartes. Il montre comment la carte est devenue un outil de pouvoir pour les États et les compagnies marchandes. Les auteurs rappellent aussi le rôle des guides et des savoirs locaux, souvent effacés des récits. Une histoire richement documentée de notre manière de représenter la Terre.",
  13: "Pipo est un petit renard qui ne parvient pas à dormir les soirs de pleine lune. Une nuit, la lune devient rousse et semble l'appeler depuis le sommet de la colline. Il part à sa rencontre et croise une chouette, un hérisson et une luciole qui l'accompagnent. Ensemble, ils découvrent que la nuit n'est pas effrayante quand on la partage avec des amis. Un album doux et rassurant pour accompagner le coucher des plus jeunes.",
  14: "Au début des grandes vacances, quatre enfants décident de construire une cabane au fond du bois communal. Ils fondent un club secret avec ses règles, son mot de passe et ses missions. Mais un projet de parking menace la forêt et toutes ses cabanes. Les enfants mènent alors l'enquête et convainquent les adultes de protéger leur coin de nature. Une aventure joyeuse sur l'amitié, l'imagination et l'engagement.",
  15: "Mina est une petite fille qui rêve de voler comme les oiseaux qu'elle observe depuis sa fenêtre. Elle essaie des ailes en carton, un parapluie et même un cerf-volant géant, sans succès. Son grand-père lui apprend alors comment les oiseaux et les avions tiennent dans les airs. Mina comprend que la patience et la curiosité sont les premiers pas vers son rêve. Une histoire pleine d'énergie qui encourage les enfants à persévérer.",
  16: "Ce livre raconte comment les humains ont appris à compter, des entailles sur les os jusqu'aux nombres de l'informatique. Il présente les systèmes de numération des Babyloniens, des Égyptiens, des Mayas et des Indiens. Le lecteur découvre l'invention décisive du zéro et la longue route des chiffres jusqu'en Europe. Des exemples simples permettent de manipuler soi-même ces anciennes façons de calculer. Une introduction claire et vivante à l'histoire des mathématiques.",
  17: "Comment une graine sait-elle quand germer, et pourquoi certains animaux vivent-ils plus de cent ans ? Ce livre explore dix énigmes du vivant que la science a résolues ou étudie encore. Chaque chapitre présente une question, les expériences menées et les réponses actuelles. Les explications restent accessibles sans sacrifier la rigueur scientifique. Un ouvrage idéal pour découvrir la biologie par la curiosité.",
  18: "Pourquoi le ciel est-il bleu le jour et rouge au coucher du soleil ? Ce livre part de questions simples de la vie quotidienne pour expliquer la physique de la lumière et de l'atmosphère. Il aborde aussi les arcs-en-ciel, les nuages, les aurores polaires et la couleur de la mer. Des schémas et de petites expériences à faire chez soi accompagnent chaque explication. Une porte d'entrée lumineuse vers les sciences physiques pour tous les âges.",
  19: "Bien avant les instruments modernes, les marins et les voyageurs ont appris à lire les vents pour se déplacer. Cet atlas rassemble les cartes et les récits qui décrivent les vents dominants à travers les siècles. Il montre comment les moussons ont rythmé le commerce de l'océan Indien et la navigation méditerranéenne. Les légendes associées aux vents y côtoient les premières observations scientifiques. Un ouvrage historique original qui relie climat, voyages et cultures.",
  20: "Dans une ville d'eau au début du XXe siècle, un inventeur excentrique organise un bal où dansent des automates. Parmi les invités, une jeune pianiste remarque qu'un automate semble improviser ses pas. Elle se lie d'amitié avec le fils de l'inventeur, qui cache un lourd secret familial. Au fil de la soirée, les masques tombent et les destins se croisent. Un roman élégant et mélancolique sur l'art, l'illusion et ce qui nous rend humains.",
};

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
  // SCÉNARIO dernière demande de recommandations ancienne (13 décembre 2026,
  // demande du 2026-12-16) : quota entièrement disponible, historique visible.
  felix: {
    nom: 'Ancien', prenom: 'Félix', numeroNational: '99.13.06-006.44',
    rue: 'Rue des Archives', numero: '7', codePostal: '6000', commune: 'Charleroi',
    email: 'felix.ancien@example.test',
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

// Suggestions. hoursAgo : ancienneté de la demande, OU at : date et heure
// fixes (ISO 8601 avec fuseau) ; attempt : numéro de la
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
  // SCÉNARIO dernière demande au 13 décembre 2026 (Félix). Pourquoi des dates
  // fixes plutôt que hoursAgo : la demande vise une date précise, qui ne doit
  // pas glisser selon le jour où le seed est lancé. Les deux demandes sont à
  // moins de 24 h d'écart, d'où attempt 1 puis 2.
  { client: 'felix', at: '2026-12-12T15:00:00+01:00', attempt: 1, books: [7, 9] },
  { client: 'felix', at: '2026-12-13T10:30:00+01:00', attempt: 2, books: [8, 18, 17] },
];

// Listes de souhaits (demande du 2026-12-18). key : clé stable de la liste
// (UUID déterministe, donc relance sans doublon) ; hoursAgo : ancienneté de
// la validation ; books : livres dans l'ordre du client, tous disponibles au
// moment du seed. Pourquoi Bruno et Emma : la page du bibliothécaire montre
// des listes de plusieurs clients, à des dates différentes ; Alice, Chloé et
// David n'en ont aucune (tests de création à partir d'un état vide).
export const WISHLISTS = [
  { key: 'emma-1', client: 'emma', hoursAgo: 30, books: [3, 14, 18, 6] },
  { key: 'bruno-1', client: 'bruno', hoursAgo: 26, books: [1, 13, 7] },
  { key: 'bruno-2', client: 'bruno', hoursAgo: 2, books: [16, 20] },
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
