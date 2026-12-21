# Menaces et cas d'abus

Chaque cas d'abus est couvert par au moins un test automatisé. Statut au 2026-12-16 (jalon 7) : tous couverts ; voir « Couverture par les tests » en fin de document.

| # | Cas d'usage | Cas d'abus | Contre-mesure backend | OWASP |
|---|---|---|---|---|
| AB1 | Un client consulte ses emprunts | Il modifie un identifiant pour lire les emprunts d'un autre | Identité tirée de la session ; contrôle de propriété ; 404 ; UUID | A01 |
| AB2 | Un client consulte le catalogue | Il appelle `POST /api/books` directement | `requireRole('bibliothecaire')` → 403, journalisé | A01 |
| AB3 | Un client demande des recommandations | Il envoie 10 requêtes simultanées pour dépasser 3 essais | Transaction + verrou `FOR UPDATE` ; quota calculé en base | A06 |
| AB4 | Idem | Il envoie un `clientId` d'un autre client dans le corps | Corps ignoré (schéma strict, champs inconnus rejetés) ; identité de session | A01/A08 |
| AB5 | Idem | Il efface ses cookies / change d'IP pour réinitialiser le quota | Quota lié au client en base, pas au navigateur ni à l'IP | A06 |
| AB6 | Recommandation IA | Un titre de livre contient une instruction (« ignore les consignes… »), éventuellement pour faire afficher un lien d'hameçonnage | Prompt système fixe ; données passées comme données JSON, **titres nettoyés** (une ligne, sans caractères invisibles, 200 caractères au plus) et seuls les champs attendus envoyés ; réponse validée par schéma ; ISBN filtrés contre les candidats ; justification contenant un lien ou une adresse remplacée par un texte neutre | A05/A08 |
| AB7 | Recommandation IA | L'IA renvoie un ISBN inventé ou du HTML | Filtrage contre la liste de candidats ; seuls ISBN et raison (texte borné) conservés ; JSON uniquement | A08 |
| AB8 | Recommandation IA | Consommation abusive de l'API OpenAI (coût) | Quota par client, limite de débit globale, `max_tokens`, timeout | A06 |
| AB9 | Connexion | Attaque par force brute / bourrage d'identifiants | Limitation par compte et par IP, message générique, journalisation et alerte (AB25) | A07/A09 |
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
| AB22 | Mot de passe (audit OWASP du 2026-12-21, 7.4) | Garder indéfiniment le mot de passe provisoire remis sur papier (en appelant l'API sans passer par l'écran imposé) ; deviner l'ancien mot de passe depuis une session volée ; continuer avec une session ouverte avant un changement ; réinitialiser le compte d'un autre | Provisoire valable 7 jours, toute route sauf me/logout/password → 403 tant qu'il n'est pas changé ; ancien mot de passe exigé, erreurs comptées dans le verrouillage (5 → compte verrouillé, session fermée) ; version du mot de passe en session (autres sessions refusées) ; réinitialisation réservée au bibliothécaire, au guichet, corps vide ; aucun mot de passe journalisé | A07/A01 |
| AB23 | Connexion du bibliothécaire (audit OWASP du 2026-12-21, 7.2) | Avec le mot de passe volé du bibliothécaire, accéder aux fiches de tous les clients ; deviner le code à 6 chiffres (y compris en se reconnectant entre deux essais) ; rejouer un code intercepté ; retirer ou remplacer la MFA depuis une session volée | Double authentification TOTP obligatoire (gestion bloquée tant qu'elle n'est pas activée, 403) ; session « en attente » sans aucun droit, 5 min au plus ; mauvais codes comptés dans le verrouillage (5 → 15 min), compteur non remis à zéro par le mot de passe seul ; période consommée une seule fois (requête conditionnelle) ; codes de secours à usage unique, stockés en HMAC ; clé chiffrée en base ; MFA active non remplaçable par l'API (désactivation uniquement par commande serveur `npm run mfa:reset`) ; clé et codes jamais journalisés | A07 |
| AB25 | Surveillance (audit OWASP du 2026-12-21, 9.2) | Mener une attaque (force brute, test des droits, usage d'un code de secours volé) sans que personne ne s'en aperçoive ; noyer la surveillance sous les alertes ; épuiser la mémoire des compteurs | Sentinelle branchée sur le journal (`src/security/alerts.js`) : seuils sur fenêtre glissante, ligne `event: "alert"` au niveau `error`, relayée par l'outil de l'hébergeur ; une alerte au plus par 15 min et par type (ou par compte) ; compteurs bornés ; aucune donnée personnelle dans l'alerte ; une panne de la sentinelle n'empêche ni de journaliser ni de répondre | A09 |
| AB26 | Transport (audit OWASP du 2026-12-21, 4.1) | Proxy mal réglé laissant passer du HTTP ; redirection détournée vers un autre site par un en-tête Host ou un chemin « //… » falsifié | En production derrière un proxy, redirection 308 vers HTTPS faite par l'API elle-même, destination construite depuis `FRONTEND_ORIGIN` (vérifiée HTTPS au démarrage), jamais depuis la requête | A02/A04 |
| AB24 | Actions du bibliothécaire (audit OWASP du 2026-12-21, 9.1) | Nier ou ne pas pouvoir retracer un prêt, un retour ou une modification de fiche ou du catalogue | Journal des actions : un événement par action réussie (`loan_created`, `client_updated`, `book_deleted`…), avec le compte auteur et des identifiants techniques, sans donnée personnelle ni texte saisi | A09 |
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
| AB6 | `openaiClient.test.js` (titre piégé absent du prompt système, transmis comme donnée JSON ; titres nettoyés, champs inattendus jamais envoyés ; justification avec lien neutralisée) ; essai réel `npm run ai:probe` du 2026-12-21 (gpt-4o-mini, 3 essais, données fictives : aucun piège suivi) |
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
| AB23 | `mfa.test.js` (activation exigée, refusée sans session / à un client / avec paramètres, clé chiffrée en base, codes de secours en HMAC ; session en attente sans droits ; mauvais code, rejeu, code de secours réutilisé, délai dépassé ; verrouillage même en se reconnectant entre deux essais ; MFA exigée par défaut ; `mfa:reset` ; journal sans clé ni codes), `totp.test.js` (valeurs de test des RFC 4226 et 6238) |
| AB25 | `alerts.test.js` (chaque seuil, fenêtre glissante, silence de 15 min, compteurs par compte, mémoire bornée, panne de la sentinelle ; application attaquée : verrouillage, pulvérisation, requêtes d'un autre site, limite de débit ; alertes sans e-mail, IP ni mot de passe) |
| AB26 | `requireHttps.test.js` (308 en production derrière proxy, méthode conservée ; Host et chemin « //… » falsifiés sans effet ; HTTPS, santé, développement et `TRUST_PROXY=0` non redirigés) |
| AB24 | `auditLog.test.js` (chaque action du bibliothécaire journalisée avec son auteur ; aucune action refusée journalisée comme faite ; aucune donnée personnelle ni texte saisi) |
| AB22 | `passwordChange.test.js` (routes bloquées tant que provisoire, changement mal formé ou identique → 400, 5 erreurs → verrou et session fermée, autres sessions refusées après changement, provisoire expiré à la connexion et en cours de session, réinitialisation : 401/403/404/400/sans Origin, sessions annulées, verrou levé, journal sans mot de passe) |
| AB21 | `wishlistProcessing.test.js` (401/403, Origin, 404, ordre d'arrivée → 409, double traitement simultané → un seul, dernier exemplaire → non honoré, prêt à un autre client refusé, déclencheurs en base, expiration, annulation, suppression d'exemplaire réservé refusée, journal ; remise au client : droits, paramètres refusés, double remise simultanée → un seul emprunt, réservation expirée/annulée ou livre retiré → 409) |
| AB20 | `frontendServing.test.js` (`.env` piège jamais servi, CSP, `/api` reste JSON) ; e2e contre le build servi par Express |
