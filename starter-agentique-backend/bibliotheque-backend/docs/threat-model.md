# Menaces et cas d'abus

Chaque cas d'abus est couvert par au moins un test automatisé. Statut au 2026-12-16 (jalon 7) : tous couverts ; voir « Couverture par les tests » en fin de document.

| # | Cas d'usage | Cas d'abus | Contre-mesure backend | OWASP |
|---|---|---|---|---|
| AB1 | Un client consulte ses emprunts | Il modifie un identifiant pour lire les emprunts d'un autre | Identité tirée de la session ; contrôle de propriété ; 404 ; UUID | A01 |
| AB2 | Un client consulte le catalogue | Il appelle `POST /api/books` directement | `requireRole('bibliothecaire')` → 403, journalisé | A01 |
| AB3 | Un client demande des recommandations | Il envoie 10 requêtes simultanées pour dépasser 3 essais | Transaction + verrou `FOR UPDATE` ; quota calculé en base | A06 |
| AB4 | Idem | Il envoie un `clientId` d'un autre client dans le corps | Corps ignoré (schéma strict, champs inconnus rejetés) ; identité de session | A01/A08 |
| AB5 | Idem | Il efface ses cookies / change d'IP pour réinitialiser le quota | Quota lié au client en base, pas au navigateur ni à l'IP | A06 |
| AB6 | Recommandation IA | Un titre de livre contient une instruction (« ignore les consignes… ») | Prompt système fixe ; données passées comme données JSON ; réponse validée par schéma ; ISBN filtrés contre les candidats | A05/A08 |
| AB7 | Recommandation IA | L'IA renvoie un ISBN inventé ou du HTML | Filtrage contre la liste de candidats ; seuls ISBN et raison (texte borné) conservés ; JSON uniquement | A08 |
| AB8 | Recommandation IA | Consommation abusive de l'API OpenAI (coût) | Quota par client, limite de débit globale, `max_tokens`, timeout | A06 |
| AB9 | Connexion | Attaque par force brute / bourrage d'identifiants | Limitation par compte et par IP, message générique, journalisation et alerte | A07/A09 |
| AB10 | Connexion | Énumération des comptes par message ou temps de réponse | Message identique ; hachage factice si e-mail inconnu | A07 |
| AB11 | Session | Vol de cookie par XSS | `HttpOnly`, CSP côté frontend, aucune réponse HTML côté backend | A05/A07 |
| AB12 | Session | Requête forgée depuis un autre site (CSRF) | `SameSite=Strict` + vérification `Origin` | A01 |
| AB13 | Recherche catalogue | Injection SQL dans `q` ou `sort` | Requêtes paramétrées ; tri par liste blanche | A05 |
| AB14 | Toute route | Corps énorme / pagination `pageSize=1000000` | Limite de corps (10 ko) ; `pageSize` ≤ 100 | A06/A10 |
| AB15 | Toute route | Provoquer une erreur pour lire une trace de pile ou du SQL | Gestionnaire central, message générique, détail uniquement dans les journaux | A02/A10 |
| AB16 | Remontée d'erreurs client | Inonder `/api/client-errors` ou y injecter des données personnelles | Débit limité, taille bornée, champs filtrés | A09 |
| AB17 | Fiche client | Lister les numéros nationaux | Jamais renvoyés en liste ; masqués en détail ; chiffrés en base | A04/RGPD |
| AB18 | Panne base / OpenAI | Accès ouvert « par défaut » en cas d'erreur | Échec sûr : refus d'accès, 503 neutre | A10 |
| AB19 | Sauvegarde | Lire ou modifier une copie de la base (fichier volé, falsifié) | Chiffrement AES-256-GCM, clé distincte hors serveur, intégrité vérifiée avant restauration, base cible vide exigée | A02/A08/RGPD |
| AB20 | Listes de souhaits | Écrire une liste au nom d'un autre client, lire les listes des autres, y glisser un livre indisponible ou retiré, ou remplir la base de listes | Client tiré de la session, schémas stricts (`clientId` → 400) ; disponibilité revérifiée par le serveur dans une transaction ; 10 livres par liste et 5 listes / 24 h (verrou sur la fiche client) ; liste de toutes les listes réservée au bibliothécaire, sans numéro national ; purge à 12 mois | A01/A04/A06/RGPD |
| AB21 | Traitement des listes de souhaits | Passer une liste avant une plus ancienne, acter deux fois, prêter ou réserver un exemplaire déjà promis à un autre client, garder indéfiniment une copie bloquée | Ordre d'arrivée vérifié par le serveur (409) sous verrou applicatif (un traitement à la fois) ; liste verrouillée et marquée actée dans la même transaction ; index unique « une réservation en cours par exemplaire » et déclencheurs en base ; prêt limité au client titulaire ; remise au client sans aucune donnée saisie (client, exemplaire et date fixés par le serveur, réservation verrouillée) ; expiration automatique après 7 jours ; routes réservées au bibliothécaire | A01/A04 |
| AB20 | Interface servie par l'API | Obtenir un fichier hors du build (`/.env`, `../`) ou contourner la CSP | `express.static` limité au dossier `dist`, fichiers cachés refusés, CSP ADR-003 posée par l'API | A05 |

## Couverture par les tests (jalon 7, 2026-12-16)

Fichiers du backend dans `tests/` ; « frontend e2e » = `e2e/parcours.spec.js` du frontend (navigateur réel, build sous CSP).

| # | Tests |
|---|---|
| AB1 | `clientsLoans.test.js` (emprunts d'un autre client), `recommendations.test.js` (historique d'un autre client) |
| AB2 | `catalogAdmin.test.js` (client sur les routes de gestion → 403), `requireRole.test.js` |
| AB3 | `recommendations.test.js` (10 demandes simultanées → exactement 3 acceptées) |
| AB4 | `app.test.js`, `clientsLoans.test.js`, `recommendations.test.js` (`clientId` en corps ou en paramètre → 400) |
| AB5 | `recommendations.test.js` (nouvelle session sur une autre instance → quota inchangé, 429) |
| AB6 | `openaiClient.test.js` (titre piégé absent du prompt système, transmis comme donnée JSON) |
| AB7 | `openaiClient.test.js` (HTML, JSON tronqué, mauvais format), `recommendations.test.js` (ISBN inventés ou hors candidats écartés) |
| AB8 | `recommendations.test.js` (limite globale → 503 sans appel), `openaiClient.test.js` (délai réellement abandonné) |
| AB9 | `auth.test.js` (verrouillage par compte, 429 par IP) |
| AB10 | `auth.test.js` (réponse identique pour e-mail inconnu et mauvais mot de passe) |
| AB11 | `auth.test.js` (cookie HttpOnly, SameSite=Strict) ; frontend e2e (cookie illisible en JavaScript, script injecté bloqué par la CSP) |
| AB12 | `app.test.js` (Origin absente ou étrangère → 403), `robustness.test.js` (remontée d'erreurs) |
| AB13 | `catalog.test.js` (injection SQL et jokers sans effet) |
| AB14 | `app.test.js` (corps > 10 ko), `catalogQuery.test.js` (pageSize ≤ 100), `robustness.test.js` (limite générale par IP) |
| AB15 | `robustness.test.js` (erreur inattendue → 500 neutre, détail seulement dans le journal) |
| AB16 | `robustness.test.js` (schéma strict, données personnelles effacées, débit limité) ; frontend `errorReporter.test.js` et e2e |
| AB17 | `clientsLoans.test.js` (liste sans numéro, détail masqué), `nationalNumber.test.js` |
| AB18 | `openaiClient.test.js` (pannes → AiUnavailableError), `recommendations.test.js` (503 neutre), `robustness.test.js` (AB15) |
| AB19 | `backup.test.js` (aucune donnée en clair, mauvaise clé et fichier modifié refusés sans écriture, base non vide refusée, aller-retour) |
| AB20 | `wishlists.test.js` (401/403, Origin, `clientId` refusé, livres indisponibles/retirés/inconnus refusés sans enregistrement, isolement entre clients, 6e liste et demandes simultanées → 429, tri sans numéro national, journal sans titre ni ISBN), `db/schema.test.js` (rang borné, cascade), `purge.test.js` |
| AB21 | `wishlistProcessing.test.js` (401/403, Origin, 404, ordre d'arrivée → 409, double traitement simultané → un seul, dernier exemplaire → non honoré, prêt à un autre client refusé, déclencheurs en base, expiration, annulation, suppression d'exemplaire réservé refusée, journal ; remise au client : droits, paramètres refusés, double remise simultanée → un seul emprunt, réservation expirée/annulée ou livre retiré → 409) |
| AB20 | `frontendServing.test.js` (`.env` piège jamais servi, CSP, `/api` reste JSON) ; e2e contre le build servi par Express |
