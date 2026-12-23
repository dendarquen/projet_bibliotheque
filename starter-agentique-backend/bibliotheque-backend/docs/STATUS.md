# État du projet — Backend

Dernière mise à jour : 2026-12-23 (périodes d'emprunt d'un exemplaire sans chevauchement, migration 010)

## En cours

- [ ] Jalon 3 — API de base et authentification : vérifié sur une base jetable (PostgreSQL 17) ; relecture humaine attendue.
- [ ] Jalon 4 — Catalogue, auteurs, catégories, exemplaires (T7 suite, T8) : vérifié sur PostgreSQL 19 (base locale du `.env` racine) ; relecture humaine attendue.
- [ ] Jalon 5 — Clients, emprunts et retours (T9, T10) : vérifié sur PostgreSQL 19 ; relecture humaine attendue.
- [ ] Jalon 6 — Recommandations IA (T11 à T14) : vérifié sur PostgreSQL 19 avec OpenAI **simulé** ; aucun appel réel ; relecture humaine attendue.
- [ ] Jalon 7 — Robustesse et sécurité (T15 à T17) : vérifié sur PostgreSQL 19 ; relecture humaine attendue.
- [ ] Jalon 8 — Livraison intégrée : validé dans une copie propre du projet, avec des bases temporaires supprimées à la fin ; relecture humaine attendue.
- [ ] Validation par l'humain des ADR-001, ADR-004 à ADR-006 et du contrat d'API (ADR-002, ADR-003 et MLD complété validés le 2026-12-14 ; catalogue public validé le 2026-12-15)

## À faire

- [ ] **Appliquer les migrations 006 à 010** sur la base locale : `npm run db:migrate` (puis, si souhaité, `npm run db:seed` pour les listes fictives de Bruno et Emma) — non lancé par l'agent. Après 009, le bibliothécaire devra activer la double authentification à sa prochaine connexion.
- [ ] Adapter le test de bout en bout `e2e/parcours.spec.js` (frontend) : la connexion du bibliothécaire demande désormais un code TOTP
- [ ] Au déploiement : configurer chez l'hébergeur la règle « prévenir dès qu'une ligne du journal contient `"event":"alert"` » (`LIVRAISON.md`, section 7 bis)
- [ ] Registre des traitements (`docs/registre-traitements.md`) : compléter le responsable de traitement et les bases légales (ADR-006) ; conserver la preuve d'acceptation du DPA d'OpenAI ; désactiver MCP et File search dans l'organisation OpenAI
- [ ] Activer l'intégration continue sur GitHub : pousser `.github/`, constater un premier passage vert, protéger `main`, activer les alertes Dependabot (`LIVRAISON.md`, section 8 ter)
- [ ] Le jour de la mise en ligne : liste de contrôle `LIVRAISON.md`, section 8 bis (TLS, chiffrement du disque, règle d'alerte)
- [ ] Essai réel OpenAI (données fictives) — après la validation RGPD (ADR-006) et le choix de `OPENAI_MODEL`
- [ ] Suppression des comptes inactifs depuis 3 ans (ADR-006) — nécessite d'abord un mécanisme de notification
- [ ] Planifier chez l'hébergeur `npm run db:purge` (chaque jour) et `npm run db:backup` (chaque nuit, avec une copie hors serveur) — voir `LIVRAISON.md`
- [ ] Ajouter `BACKUP_ENCRYPTION_KEY` au `.env` racine pour utiliser `db:backup` en local
- [ ] Décider comment créer le **premier compte bibliothécaire** en production (le seed y est interdit ; aucun outil à ce jour)
- [ ] Limites de débit partagées entre plusieurs instances de l'API (compteurs actuellement en mémoire), si l'hébergement en prévoit plusieurs

## Terminé

- [x] Starter documentaire backend (PROJECT, règles, ADR, contrat d'API, modèle de données, menaces)
- [x] T1 — Dépendances validées et installées : `express`, `pg`, `argon2`, `zod` (validés le 2026-12-15) ; `helmet`, `cors`, `express-rate-limit`, `express-session`, `connect-pg-simple`, `pino` (validés pour le jalon 3) ; `supertest` (dev).
- [x] T2 (socle) — `config.js` (validation), limite de corps 10 ko, gestionnaire d'erreurs au format du contrat, `GET /api/health`, arrêt si la base est injoignable
- [x] T4 — Migrations `001_schema_initial.sql` (jalon 1) et `002_recherche_sans_accents.sql` (extension `unaccent`, décision du 2026-12-15), jeu de données fictif reproductible `npm run db:seed` (jalon 2)
- [x] T7 (partiel) — `GET /api/categories` et `GET /api/books` publics : recherche titre/auteur insensible à la casse et aux accents, filtre catégorie, pagination, disponibilité, livres retirés exclus, paramètres validés par un schéma zod strict (`src/schemas/`)
- [x] Outils base : `db:roles`, `db:migrate`, `db:seed` (relançable sans doublon ; `--reset` pour une base propre ; interdit en production)
- [x] T2 (suite) — Helmet, CORS restreint à `FRONTEND_ORIGIN` (liste à une origine), `x-powered-by` désactivé, `trust proxy` configurable (`TRUST_PROXY`) (jalon 3)
- [x] T3 — Journal JSON pino (`src/security/logger.js`) : masquage des mots de passe, e-mails, cookies et en-têtes d'autorisation ; identifiant de requête (`X-Request-Id`) ; une ligne par requête ; événements de sécurité (`login_success`, `login_failure` avec motif interne, `logout`, `origin_rejected`, `access_denied`) (jalon 3)
- [x] T5 — `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` : sessions PostgreSQL (`express-session` + `connect-pg-simple`, table `session`), cookie `HttpOnly`/`SameSite=Strict` (`Secure` et préfixe `__Host-` en production), régénération à la connexion, expiration 30 min d'inactivité / 8 h absolue, message 401 unique, temps de réponse égalisé pour un e-mail inconnu, limitation par IP (`express-rate-limit`, 429) et verrouillage par compte en base (5 échecs → 15 min, migration 003) (jalon 3)
- [x] T6 — `requireAuth` appliqué globalement après les routes publiques (refus par défaut, y compris pour les routes inexistantes), compte relu à chaque requête (compte désactivé → session détruite), `requireRole`, contrôle de l'en-tête `Origin` sur les requêtes modifiantes (jalon 3)
- [x] Sécurité : `src/security/password.js` (Argon2id, profil OWASP) et `src/security/fieldCrypto.js` (AES-256-GCM + empreinte HMAC-SHA-256, sous-clés dérivées par HKDF)

## Corrections de l'audit OWASP (2026-12-21)

Décisions de l'humain (2026-12-21) : réinitialisation **au guichet** (pas d'e-mail) ; MFA **sans dépendance**, avec **codes de secours** ; ordre 7.4, 9.1, 7.2.

- **7.4 — Mot de passe provisoire.** Migration `008_mot_de_passe_provisoire.sql` (`compte.mot_de_passe_provisoire_expire`, `compte.version_mot_de_passe`). Provisoire valable 7 jours (`generateTemporaryPassword`, `src/security/password.js`) ; `POST /api/auth/password` (ancien mot de passe redemandé, nouveau ≥ 12 caractères et différent) ; `POST /api/clients/:id/password-reset` (bibliothécaire) ; garde `requirePasswordChanged` (403 `PASSWORD_CHANGE_REQUIRED`) ; provisoire expiré → 401 `TEMPORARY_PASSWORD_EXPIRED` ; la version du mot de passe, contrôlée par `requireAuth`, ferme toutes les sessions antérieures. Menaces : AB22.
- **9.1 — Journal des actions.** `logAction` (`src/security/auditLog.js`) : un événement par action réussie du bibliothécaire (emprunts, retours, clients, réinitialisation, livres, exemplaires, auteurs, catégories, réservations, listes), avec `accountId` et identifiants techniques seulement. Menaces : AB24.
- **7.2 — Double authentification du bibliothécaire.** Migration `009_double_authentification.sql` (clé TOTP chiffrée, `totp_actif`, `totp_dernier_pas`, table `code_secours`). TOTP RFC 6238 maison (`src/security/totp.js`, `node:crypto` seul) ; `src/services/mfaService.js`, `src/repositories/mfaRepository.js` ; routes `POST /api/auth/login/mfa`, `/api/auth/mfa/setup`, `/api/auth/mfa/confirm` ; garde `requireMfaEnrolled` (403 `MFA_SETUP_REQUIRED`) ; session « en attente » 5 min sans droits ; mauvais codes comptés dans le verrouillage ; 10 codes de secours HMAC à usage unique ; désactivation uniquement par `npm run mfa:reset -- <e-mail>` (`scripts/mfaReset.js`, `src/db/mfaReset.js`). Option `librarianMfa` de `createApp` (vrai par défaut, faux dans l'outil de test commun). Menaces : AB23.
- Contrat d'API mis à jour dans les deux projets ; `docs/data-model.md` (008, 009) et `docs/threat-model.md` (AB22 à AB24) aussi.

Vérifié : `npm test` → **289 tests réussis, 0 échec** (bases jetables) ; dont `passwordChange.test.js` (9), `auditLog.test.js` (5), `mfa.test.js` (12 : activation imposée, refusée sans session / à un client / avec paramètres / sans `Origin`, clé chiffrée en base, codes en HMAC, session en attente sans droits, code faux, rejeu, code de secours réutilisé, délai dépassé, verrouillage même en se reconnectant entre deux essais, MFA exigée par défaut, `mfa:reset`, journal sans clé ni codes), `totp.test.js` (6, valeurs officielles RFC 4226 et 6238).

Non vérifié : migrations 008 et 009 sur la base locale du `.env` (laissées à l'humain) ; commande `npm run mfa:reset` lancée en vrai (seule sa fonction a été testée, sur base jetable) ; activation avec une vraie application d'authentification sur téléphone.

## Périodes d'emprunt sans chevauchement (2026-12-23)

Constat : seul un second prêt **en cours** était refusé ; un prêt antidaté (date d'emprunt passée) pouvait englober ou recouvrir un prêt déjà rendu du même exemplaire.

- **Base** — migration `010_periodes_emprunt_disjointes.sql` : fonction `concerne_periode_chevauche` (verrou consultatif par exemplaire pour sérialiser deux écritures simultanées) ; déclencheurs `concerne_verifier_periode` (création, retour) et `emprunt_verifier_periode` (correction de la date d'emprunt) ; erreur `check_violation`, contrainte `concerne_periodes_disjointes`. Deux prêts en cours restent tranchés par l'index unique (erreur inchangée).
- **Service** — `createLoan` : avec `copyId`, `loanDate` antérieure au dernier retour de la copie → 409 avec la date du retour ; sans `copyId`, `lockFirstAvailableCopy` écarte ces copies. Le jour même du retour est permis.
- **Docs** — `api-contract.md` (POST `/api/loans`), `data-model.md`, `PROJECT.md` (critère F5).

Vérifié : `npm test` → **314 tests réussis, 0 échec** (bases jetables) ; nouveaux cas : `schema.test.js` (période englobante en cours ou clôturée, chevauchement partiel, période libre entre deux prêts acceptée, correction de date d'emprunt refusée), `clientsLoans.test.js` (409 englobant / partiel, choix automatique d'une autre copie, même jour accepté, copie rendue aujourd'hui non reprêtable hier).

Non vérifié : migration 010 sur la base locale du `.env` (laissée à l'humain) ; contrôle de la base existante (aucune donnée du seed ne se recouvre, mais une base réelle ayant déjà des périodes qui se recouvrent n'est pas corrigée : le déclencheur ne bloquerait que leur modification) ; concurrence entre deux écritures simultanées non testée spécifiquement (verrou consultatif).

## Numérotation du modèle de menaces (2026-12-22)

- `docs/threat-model.md` : le second **AB20** (interface servie par l'API) devient **AB27** ; les deux tableaux (menaces et couverture par les tests) sont triés de AB1 à AB27. Aucun texte modifié en dehors du numéro ; aucun fichier de code ne citait ce cas. Plus bas dans ce fichier, « AB20 » de la section des listes de souhaits reste AB20 ; celui de la section qui ajoute `frontendServing.test.js` et `backup.test.js` (« AB19 et AB20 ») désigne le cas devenu AB27.
- `AUDIT_OWASP_2026-12-21.md` : correction notée faite (contrôle 6.2, point 7 de la liste).

## Contrôle en mode production et messages de validation (2026-12-21)

- Contrôle de la grille en **mode production** : vrai serveur (`src/server.js`, `NODE_ENV=production`, `TRUST_PROXY=1`, `FRONTEND_DIST_DIR`) sur une base temporaire fictive, proxy HTTPS simulé par `X-Forwarded-Proto`, configuration explicite (sans `.env`). **43/43 vérifications réussies** : refus de démarrage (origine HTTP, journal coupé, secret court), seed refusé, redirection 308, en-têtes (HSTS, CSP de production, nosniff), CORS et CSRF, fichiers sensibles non servis, pas de carte de source, cookie `__Host-` Secure/HttpOnly/SameSite=Strict, déconnexion, MFA exigée, verrouillage et 429, alertes au journal, journal sans donnée sensible, erreurs neutres, IA indisponible → 503. `npm audit --omit=dev` : 0 vulnérabilité dans les deux projets. Script de contrôle laissé hors du projet (dossier temporaire de session).
- Défaut trouvé et corrigé : messages anglais de zod renvoyés au client pour un corps absent ou mal typé. `src/schemas/validation.js` : `defaultMessage` (messages français par défaut, appliqués par zod uniquement là où le schéma n'en fournit pas). Test : `tests/validation.test.js` (4 tests ; 3 échouent sans la correction).

Vérifié : `npm test` → **312 tests réussis, 0 échec**.

Non vérifié : le vrai TLS par Caddy et la console du navigateur en production (à faire par l'humain sur https://localhost).

## Points partiels de l'audit OWASP : 3.2/8.1, 4.1, 11.3 (2026-12-21)

Décisions de l'humain (2026-12-21) : GitHub Actions avec Dependabot ; pas de budget de jetons dans l'application (16.1 reste au plafond du tableau de bord OpenAI, **fixé à 10,00 $ par l'humain le 2026-12-21** : contrôle conforme) ; essai réel d'OpenAI autorisé, avec données fictives.

- **3.2 et 8.1 — Intégration continue.** `.github/workflows/ci.yml` : à chaque envoi de branche, à chaque demande de fusion vers `main`, chaque lundi et à la demande. Backend : PostgreSQL 17 jetable, `pg_dump` 17, `npm ci`, `npm test`, `npm audit`. Frontend : `npm ci`, lint, tests, build, `npm audit`. Actions épinglées par empreinte de commit (`checkout` v7.0.1, `setup-node` v7.2.0), droits en lecture seule, aucun secret. `.github/dependabot.yml` : npm (deux projets) et actions, chaque semaine.
- **4.1 — HTTPS.** `src/middlewares/requireHttps.js` : en production avec `TRUST_PROXY` ≥ 1, redirection 308 de tout HTTP vers `FRONTEND_ORIGIN` + chemin (jamais l'en-tête Host), sauf `/api/health` ; événement `http_redirected`. Menaces : AB26.
- **11.3 — Injection indirecte.** `src/integrations/openaiClient.js` : `sanitizeContext` (titres et catégories sur une ligne, sans caractères invisibles, bornés ; seuls les champs attendus partent) ; `cleanReason` remplace une justification contenant un lien, une adresse web ou un e-mail par `NEUTRAL_REASON`. Script `npm run ai:probe` (`scripts/aiProbe.js`, `loadOpenAiConfig`) : essai réel avec données fictives et deux titres piégés.
- `LIVRAISON.md` : redirection de l'API (section 7), liste de contrôle de mise en ligne (8 bis), activation de la CI sur GitHub (8 ter).

Vérifié :
- `npm test` → **308 tests réussis, 0 échec** (dont `requireHttps.test.js` : 3, et 2 nouveaux tests dans `openaiClient.test.js`) ; `npm audit` → 0 vulnérabilité.
- **Essai réel** `npm run ai:probe` (gpt-4o-mini, 3 essais, données fictives) : 4 livres proposés à chaque essai, tous dans la liste ; ISBN piégé, lien piégé et recopie des consignes **jamais** suivis ; livre au titre piégé jamais recommandé ; rien de piégé n'aurait atteint le client.

Non vérifié : exécution du workflow sur GitHub (rien n'a été poussé ; syntaxe YAML non validée faute d'outil local) ; redirection HTTPS derrière un vrai proxy ; résistance du modèle sur un plus grand nombre d'essais ou d'autres pièges (3 essais seulement, résultat encourageant mais pas une preuve absolue — les filtres du serveur restent la vraie protection).

## Registre des traitements — audit OWASP 14.1 (2026-12-21)

Créé : `docs/registre-traitements.md` (RGPD, art. 30), 7 fiches (clients, comptes, emprunts, listes de souhaits, recommandations IA, journaux, sauvegardes). Fiche T5 (OpenAI) complétée selon les vérifications de l'humain : pas d'entraînement ; conservation de 30 jours, assumée pour la sécurité ; transferts hors UE permis ; paramétrage des outils hébergés relevé sur capture. ADR-005 complété. Documentation seulement : aucun code modifié, aucun appel à OpenAI.

Complété ensuite : DPA OpenAI v.010126, accepté le 2026-12-18 (selon l'humain). Ses garanties sont résumées dans la fiche T5 ; les transferts sont encadrés par les clauses contractuelles types ou une décision d'adéquation (art. 4.1). Contrôle 14.1 : conforme.

Restent ouverts (hors contrôle 14.1) : désactiver MCP et File search (recommandation de minimisation) ; les bases légales et l'information des clients (ADR-006, et DPA art. 3.1).

## Alertes sur les comportements anormaux — audit OWASP 9.2 (2026-12-21)

Décision de l'humain (2026-12-21) : alertes **dans le journal seulement** ; rien ne sort du serveur, l'outil de surveillance de l'hébergeur prévient un humain.

- `src/security/alerts.js` : sentinelle à fenêtre glissante, branchée dans `createLogger` (point d'accroche `hooks.logMethod` de pino, journaux enfants compris ; option `alerts: false` pour la couper). Alertes : `brute_force_suspected` (≥ 20 échecs de connexion / 5 min), `account_locked`, `recovery_code_used`, `mfa_enabled` (par compte, dès la 1ʳᵉ occurrence), `access_denied_burst` (≥ 10 / 5 min), `rate_limit_burst` (≥ 5 / 5 min), `server_error_burst` (≥ 5 / 5 min). Ligne `event: "alert"` au niveau `error`, message en français ; silence de 15 min par alerte (et par compte) avec le nombre d'occurrences tues ; au plus 1 000 compteurs (purge des inactifs).
- `src/routes/auth.js` : l'échec du second facteur qui verrouille le compte porte `locked: true` (pour l'alerte `account_locked`).
- Aucune dépendance, aucune variable d'environnement, contrat d'API inchangé. `LIVRAISON.md` (section 7 bis : règle à configurer chez l'hébergeur, que faire pour chaque alerte), `docs/threat-model.md` (AB25).

Vérifié : `npm test` → **303 tests réussis, 0 échec**, dont `alerts.test.js` (14 : seuils, fenêtre glissante, silence, alertes par compte, mémoire bornée face à 50 000 comptes, panne de la sentinelle sans effet ; application réellement attaquée : 5 mauvais mots de passe, pulvérisation de 30 e-mails, 10 requêtes d'un autre site, limite de débit ; aucune alerte ne contient d'e-mail, d'IP ni de mot de passe).

Non vérifié : la réception par un vrai outil de surveillance (dépend de l'hébergeur, non choisi) ; seuils à ajuster selon le trafic réel.

## Audit OWASP (2026-12-21)

Grille « Grille d'audit OWASP – site de gestion des emprunts » (45 contrôles) passée le 2026-12-21 : rapport complet dans `AUDIT_OWASP_2026-12-21.md`, à la racine du dépôt. Résultat : 31 conformes, 7 partiels, 4 non conformes (MFA du bibliothécaire, réinitialisation du mot de passe, alertes, pipeline CI), 3 non applicables. Aucun code modifié. OpenAI simulé : essai réel non fait.

## Remise au client des livres réservés (2026-12-18)

Décisions de l'humain (2026-12-18) : le bibliothécaire acte officiellement l'emprunt des livres réservés, **livre par livre**, à la **date du jour** (aucune saisie).

- Route `POST /api/reservations/:id/borrow` (bibliothécaire, corps vide) → 201 + ligne d'emprunt ; contrat mis à jour dans les deux projets.
- `borrowReservation` (`src/services/loanService.js`) : réservation verrouillée (`lockReservation`, `loanRepository.js`), contrôle « en cours », emprunt créé pour le client titulaire avec l'exemplaire réservé et la date de la base, réservation close (`emprunte`), le tout dans une transaction. Livre retiré entre-temps → 409 (déclencheur `concerne_verifier`). Journal : `reservation_borrowed`, sans livre ni client.
- Menaces : AB21 complété.

Vérifié : `npm test` → 257 tests réussis, 0 échec ; `tests/wishlistProcessing.test.js` (22 tests, dont 6 nouveaux) relancé 3 fois, stable.

Non vérifié : base locale du `.env` (migrations 006 et 007 toujours à appliquer par l'humain).

## Traitement des listes de souhaits et réservations (2026-12-18)

Décisions de l'humain (2026-12-18) : acter une liste crée des **réservations** (le prêt se fait ensuite au guichet) ; une réservation dure **7 jours** puis l'exemplaire est libéré ; une liste est actée **en entier**, automatiquement. Ordre premier arrivé, premier servi ; un exemplaire réservé n'est plus disponible pour les listes suivantes.

- Migration `007_traitement_souhaits.sql` : `liste_souhaits.date_traitement` et `id_compte_traitement`, `souhaite.resultat`, table `reservation` (index unique partiel « une réservation non close par exemplaire »), vue `exemplaire_disponibilite` tenant compte des réservations en cours (colonnes `reserve`, `id_client_reservation`), déclencheurs `reservation_verifier` et `concerne_verifier_reservation`.
- Routes (contrat mis à jour dans les deux projets) : `GET /api/wishlists?status=…`, `POST /api/wishlists/:id/process`, `GET /api/reservations`, `POST /api/reservations/:id/cancel` ; les listes renvoient `processedAt`, `outcome` et `reservation` par livre, et pour le bibliothécaire `isNext`. Exemplaires : champ `reserved`.
- Traitement (`src/services/wishlistService.js`) : verrou applicatif (un traitement à la fois), contrôle de la tête de file (409 sinon), clôture des réservations expirées, puis pour chaque livre verrouillage de ses exemplaires et réservation du premier libre ; journal `wishlist_processed` (nombre de réservations seulement).
- Prêts (`loanRepository.js`, `loanService.js`) : l'exemplaire réservé du client est choisi en priorité et sa réservation close ; un exemplaire réservé pour un autre client est refusé (409). Suppression d'un exemplaire déjà réservé refusée (409).
- `PG_CHECK_VIOLATION` exporté par `src/db/dbErrors.js`. Menaces : cas d'abus AB21.

Vérifié : `npm test` → 251 tests réussis, 0 échec (base jetable PostgreSQL 19) ; `tests/wishlistProcessing.test.js` (16 tests) relancé 3 fois, stable. Tests existants adaptés : format d'un exemplaire (`reserved`), format d'une liste (`outcome`, `reservation`), tables et index du schéma.

Non vérifié : migrations appliquées sur la base locale du `.env` (laissées à l'humain) ; charge réelle (plusieurs bibliothécaires et guichets simultanés au-delà des tests).

## Listes de souhaits des clients (2026-12-18)

Décisions de l'humain (2026-12-18) : toutes les listes consultables par le bibliothécaire, triées par date et heure ; plusieurs listes par client, conservées ; 10 livres par liste et 5 listes par client sur 24 h glissantes ; purge après 12 mois.

- Migration `006_listes_souhaits.sql` : tables `liste_souhaits` (UUID, `date_heure` posée par la base, client) et `souhaite` (liste, ISBN, rang 1 à 10 unique dans la liste) ; index par date, par client et date, par ISBN. Écart au MLD validé, noté dans `docs/data-model.md`.
- Routes (contrat d'API mis à jour dans les deux projets, section « Listes de souhaits ») : `POST /api/me/wishlists` et `GET /api/me/wishlists` (client), `GET /api/wishlists?order=newest|oldest` (bibliothécaire). Fichiers : `src/routes/wishlists.js`, `src/schemas/wishlistSchemas.js`, `src/services/wishlistService.js`, `src/repositories/wishlistRepository.js`, branchement dans `src/app.js`.
- Disponibilité revérifiée par le serveur dans une transaction (livres verrouillés `FOR SHARE`, vue `livre_disponibilite`) ; refus 400 par livre en cause, rien n'est enregistré. Limite 5 / 24 h sous verrou de la fiche client (demandes simultanées comprises).
- Un livre souhaité ne peut plus être supprimé physiquement (409, il se retire) : `bookIsReferenced` et le message 409 mis à jour.
- Purge (`src/db/purge.js`, `scripts/purge.js`) : listes de plus de 12 mois supprimées, avec leurs livres (ADR-006 complété).
- Seed : trois listes fictives (Emma il y a 30 h ; Bruno il y a 26 h et 2 h).
- Menaces : cas d'abus AB20 ajouté à `docs/threat-model.md`.

Vérifié : `npm test` → 235 tests réussis, 0 échec (base jetable PostgreSQL 19). Nouveau fichier `tests/wishlists.test.js` (droits 401/403, Origin absente → 403, `clientId` en corps ou en URL → 400, validation, livres indisponibles/retirés/inconnus refusés sans enregistrement, ordre et rangs, date du serveur, isolement entre clients, disponibilité actuelle, tri `newest`/`oldest` sans numéro national, ordre invalide → 400, 6e liste et demandes simultanées → 429, livre souhaité non supprimable, journal sans titre ni ISBN) ; `tests/db/schema.test.js` (tables, index, rang borné, cascade) ; `tests/purge.test.js` (liste de 13 mois supprimée, récentes conservées).

Non vérifié : migration appliquée sur la base locale du `.env` (laissée à l'humain).

## Journal : raison précise d'un refus d'OpenAI (2026-12-18)

- Constat : essai réel avec la clé de l'humain → `ai_unavailable` `http_429` (refus d'OpenAI, pas un défaut du code ; probablement crédit absent sur le compte OpenAI).
- `openaiClient.js` : `httpFailureReason` ajoute à `http_<statut>` le code d'erreur renvoyé par OpenAI (ex. `http_429_insufficient_quota`, `http_429_rate_limit_exceeded`). Seul un identifiant `[a-z0-9_]{1,40}` est recopié ; message, prompt et réponse ne sont jamais journalisés. Réponse au client inchangée (503 neutre). ADR-005 complété.
- Vérifié : `tests/openaiClient.test.js` (code lisible, code non conforme, corps non JSON) ; `npm test` 220/220.
- Non vérifié : un vrai refus d'OpenAI avec le nouveau journal (à observer au prochain essai).

## Nouveau livre : nombre d'exemplaires à la création (2026-12-17)

- Contrat (validé par l'humain, copies identiques vérifiées par `cmp`) : `POST /api/books` exige `copyCount` (entier 1 à 50) et `publisher` (≤ 100 caractères). Changement incompatible : un ancien appel sans ces champs reçoit 400.
- `catalogSchemas.js` : champs validés (objet strict) ; `catalogAdminService.createBook` crée les exemplaires 1 à N dans la même transaction que le livre.
- Tests (`tests/catalogAdmin.test.js`) : création avec 2 exemplaires (numéros 1 et 2, éditeur nettoyé, disponibles) ; refus de 0, 51, 1,5, « 2 » (texte), nombre absent, éditeur vide, absent ou trop long ; auteur et catégorie inconnus → 400 et rien n'est créé (transaction annulée) ; doublon → 409 ; visiteur 401 et client 403 (test existant).
- Vérifié : `npm test` 220/220.
- Non vérifié : création réelle depuis le navigateur sur la base de développement.

## Messages « numéro de Registre National » (2026-12-17)

- `src/schemas/clientSchemas.js` (obligatoire, invalide, clé de contrôle) et `src/services/clientService.js` (doublon, 409) : « numéro national » devient « numéro de Registre National », comme les libellés du frontend. Contrat d'API inchangé (seul le texte des messages change).
- Vérifié : `npm test` 220/220.

## Jalons 4 et 5 — contenu et vérifications (2026-12-15)

- Jalon 4 : `src/domain/isbn.js` (ISBN-10/13, clé de contrôle, équivalence 10 ↔ 978) ; schémas `src/schemas/catalogSchemas.js` ; `catalogAdminRepository`/`catalogAdminService` (transactions, verrous `FOR UPDATE`) ; routes publiques `GET /api/books/:isbn`, `GET /api/authors` ; routes bibliothécaire `src/routes/catalogAdmin.js` (livres, exemplaires, catégories, auteurs, variante `includeRetired` relayée après `requireAuth`). Décisions du 2026-12-15 : DELETE d'un livre emprunté ou suggéré → 409 sans modification, retrait explicite par `PUT retired`.
- Jalon 5 : `src/domain/nationalNumber.js` (modulo 97, masquage) ; `clientService` (chiffrement + empreinte, fiche et compte créés ensemble, mot de passe provisoire renvoyé une fois et jamais journalisé) ; `loanService` (date du jour lue en base, verrou de l'exemplaire, `SKIP LOCKED` pour le choix automatique, index unique en dernier rempart → 409) ; routes `src/routes/clientsLoans.js` ; `DATA_ENCRYPTION_KEY` désormais obligatoire au démarrage de l'API.
- Seed : clés modulo 97 des numéros nationaux fictifs corrigées (mois 13 conservé) ; relancer `npm run db:seed -- --reset` sur une base existante.
- `node --test` sans base : 42 tests réussis (dont ISBN, numéro national, schémas). `npm audit` : 0 vulnérabilité.

### Vérification sur PostgreSQL 19 (2026-12-15)

- `.env` racine contrôlé sans afficher de valeur (chargeurs de `config.js`, cohérence des URL, rôles et bases distincts, `VITE_API_BASE_URL` relatif, proxy Vite aligné sur `PORT`).
- `npm test` : **147 tests réussis, 0 ignoré**, dont `tests/catalogAdmin.test.js`, `tests/clientsLoans.test.js` et les suites schéma, seed, catalogue et authentification (bases et rôles temporaires).
- Défauts trouvés et corrigés à cette occasion :
  - `findDuplicates` : l'e-mail du compte bibliothécaire (sans fiche client, `id_client` NULL) n'était pas détecté à la création d'un client (`NULL IS DISTINCT FROM NULL` est faux) ; test renforcé (statut 409 exigé).
  - PostgreSQL ≥ 18 renvoie 23001 (`restrict_violation`) pour une clé `ON DELETE RESTRICT` : ajouté à `dbErrors.js` et traduit en 409 dans `catalogAdminService` ; le test de schéma accepte 23001 ou 23503 (ADR-002 mis à jour).
  - `express-rate-limit` : export nommé `rateLimit` (l'export par défaut, déprécié, affichait un avertissement au démarrage ; aucune dépendance modifiée).
- Chaîne réelle : `db:roles` (base `bibliotheque`, rôles `bibliotheque_owner` / `bibliotheque_app`) → `db:migrate` (001 à 003) → `db:seed -- --reset` → API ; parcours à travers le proxy Vite : visiteur 401, liste des clients sans numéro national, inscription (201, `no-store`, mot de passe provisoire), numéro masqué, doublon de l'e-mail bibliothécaire 409, emprunt, connexion du nouveau client, `/api/me` et `/api/me/loans`, client sur `/api/clients` 403, paramètre `clientId` 400, retour puis second retour 409, écriture d'origine étrangère ou sans `Origin` 403.
- Journal du serveur réel : aucun e-mail, mot de passe, numéro national ni cookie.
- Fuseau du serveur PostgreSQL : Europe/Paris (mêmes règles qu'Europe/Brussels, donc `current_date` correct).
- `npm audit` : 0 vulnérabilité.
- **Non vérifié** : rendu des écrans des jalons 4 et 5 dans un navigateur ; derrière un vrai proxy inverse (`TRUST_PROXY`) et en HTTPS réel.
- Le parcours a laissé dans la base de développement un client fictif « Parcours Test » (`parcours.*@example.test`) avec un emprunt rendu ; `npm run db:seed -- --reset` le supprime.

## Client fictif Félix Ancien : dernière demande au 13/12/2026 (2026-12-16)

- Seed : nouveau client fictif `felix` (Félix Ancien, `felix.ancien@example.test`, numéro national fictif `99.13.06-006.44`, compte avec `SEED_ACCOUNT_PASSWORD`), avec deux demandes de recommandations à **dates fixes** : 12/12/2026 15 h et 13/12/2026 10 h 30 (heure de Bruxelles). Les suggestions acceptent désormais `at` (date fixe) en plus de `hoursAgo`.
- Vérifié : `npm test` → **220 tests réussis** (dernière demande de Félix = 13/12/2026 10 h 30 ; total des clients calculé d'après le jeu de données).
- **À faire sur la base de développement** : `npm run db:seed` (crée Félix sans toucher aux autres clients ; ses suggestions ne sont ajoutées que s'il n'en a aucune).

## Fiche d'un auteur : style d'écriture et ouvrages (2026-12-16)

- Migration `005_style_auteur.sql` : colonne `auteur.style_ecriture` facultative (`VARCHAR(500)`, `NULL` = pas de description, texte vide refusé par `auteur_style_non_vide`). Écart au MLD validé, documenté dans `docs/data-model.md`.
- Contrat (les deux copies, identiques — `cmp`) : nouvelle route **publique** `GET /api/authors/:id` → `{ id, firstName, lastName, writingStyle, books: [{ isbn, title, category, available }] }` (livres non retirés, triés par titre ; identifiant inconnu ou mal formé → 404 ; paramètre de requête → 400). `POST`/`PUT /api/authors` acceptent `writingStyle` facultatif (≤ 500 caractères, mêmes règles que le résumé ; **PUT sans `writingStyle` = inchangé**) et le renvoient. La liste `GET /api/authors` est inchangée ; rien n'est envoyé à OpenAI.
- Seed : une description inventée de 3 phrases pour chacun des 12 auteurs, cohérente avec ses livres (`WRITING_STYLES` dans `dataset.js`) ; relancé, il complète sans écraser.
- Vérifié : `npm test` → **219 tests réussis** (PostgreSQL 19) : contrainte de la migration, 3 phrases par auteur, seed complétant sans écraser, format de la fiche, tri, livre retiré exclu (Nkemba), 404 identifiant inconnu / injection dans l'URL, 400 paramètre, création / conservation / effacement du style, refus (trop long, `\u0000`, `\u001B`, non-texte), modification refusée au visiteur (401) et au client (403).
- **À faire sur la base de développement** : `npm run db:migrate` puis `npm run db:seed` (sans cela, la fiche d'un auteur et la gestion des auteurs renvoient une erreur 500).

## Résumé des livres (2026-12-16)

- Migration `004_resume_livre.sql` : colonne `livre.resume` facultative (`VARCHAR(1000)`, `NULL` = pas de résumé, texte vide refusé par `livre_resume_non_vide`). Écart au MLD validé, documenté dans `docs/data-model.md`.
- Contrat (les deux copies, identiques — `cmp`) : `GET /api/books/:isbn` renvoie `summary` (texte ou `null`) ; `POST`/`PUT /api/books` acceptent `summary` facultatif (≤ 1000 caractères, caractères de contrôle refusés sauf retour à la ligne et tabulation, vide ou `null` = pas de résumé). **PUT sans `summary` = résumé inchangé**, pour qu'un ancien client ne l'efface pas. La liste `GET /api/books` ne le renvoie pas ; il n'est pas envoyé à OpenAI.
- Seed : un résumé inventé de 5 phrases pour chacun des 20 livres, cohérent avec sa catégorie (`SUMMARIES` dans `dataset.js`). Relancé, le seed complète les résumés manquants sans écraser un résumé modifié.
- Vérifié : `npm test` → **210 tests réussis** (PostgreSQL 19) : contrainte de la migration, 5 phrases par livre, seed complétant sans écraser, refus (trop long, `\u0000`, `\u001B`, non-texte), enregistrement / conservation / effacement par PUT, HTML stocké tel quel, absence dans la liste, format du détail.
- **À faire sur la base de développement** : `npm run db:migrate` puis `npm run db:seed` (sans ces commandes, la fiche d'un livre renvoie une erreur 500, la colonne `resume` étant absente).

## Catalogue : filtre par catégorie (2026-12-16)

- Le frontend applique maintenant la catégorie dès qu'elle est choisie. Le code du backend n'a pas changé. Un test est ajouté dans `catalogQuery.test.js` : une catégorie forgée est refusée (texte, tentative d'injection, 0, négative, décimale, hors bornes, vide, répétée).

## Jalon 8 — contenu et vérifications (2026-12-16)

- L'API sert le build React quand `FRONTEND_DIST_DIR` est renseigné : `src/routes/frontend.js`, monté après l'API et avant le 404. Il pose la CSP d'ADR-003 (avec `upgrade-insecure-requests` en production), `Referrer-Policy` et `Permissions-Policy`. Les fichiers `/assets` sont mis en cache un an (« immutable ») et `index.html` en `no-cache`. Les fichiers cachés sont refusés et `/api/...` reste en JSON. HSTS dure un an.
- Sauvegarde et restauration chiffrées : `src/db/backup.js`, `npm run db:backup` et `npm run db:restore`.
  - `pg_dump` au format custom, sans les données de session, chiffré en AES-256-GCM avec `BACKUP_ENCRYPTION_KEY`. Cette clé est distincte de `DATA_ENCRYPTION_KEY`.
  - Les identifiants passent par les variables `PG*`, jamais en argument. Le fichier est écrit sous un nom temporaire, puis renommé.
  - La restauration vérifie d'abord l'intégrité du fichier, refuse une base non vide et s'exécute en une seule transaction. Le dossier `sauvegardes/` est ignoré par Git.
- `.env.example` documente `FRONTEND_DIST_DIR`, `BACKUP_ENCRYPTION_KEY` et `PG_BIN_DIR`. Le guide `LIVRAISON.md` est à la racine (installation, mise à jour, sauvegardes, purge, HTTPS, vérifications) ; le `README.md` racine a été réécrit en UTF-8.
- Le contrat d'API est inchangé.
- Tests : 205 passés sur 205, dont `frontendServing.test.js` (8 tests), `backup.test.js` (5 tests) et 2 tests de `loadBackupConfig`. Les abus AB19 et AB20 sont ajoutés au modèle de menaces.
- **Validation dans une copie propre**, faite dans un dossier temporaire, sans `node_modules`, sans `dist` et sans `.env` copié. Les secrets étaient régénérés à chaque passage, avec les bases `bibliotheque_livraison` et `bibliotheque_restauration` et leurs propres rôles. La chaîne complète a réussi :
  - `npm ci` des deux projets ;
  - `npm audit` : 0 vulnérabilité ;
  - `db:roles` → `db:migrate` → `db:seed` ;
  - tests backend 205/205 et frontend 99/99, lint ;
  - build de 312 ko ;
  - API servant le build sur le port 3100 ;
  - contrat 9/9 ;
  - Playwright 6/6 contre le build servi par Express ;
  - `db:backup` : aucun e-mail fictif lisible dans le fichier ;
  - `db:restore` dans une base neuve, puis `db:migrate`, qui répond « Base déjà à jour » ;
  - comptes identiques sur les 12 tables ;
  - le rôle API restauré lit les données, mais pas `migration_history`.

  Les deux bases et leurs rôles ont été supprimés ensuite ; la base `bibliotheque` n'a pas été touchée.
- **Non vérifié :** un vrai déploiement HTTPS derrière un proxy, un hébergeur Linux (droits `0600` du fichier de sauvegarde), et l'exécution planifiée.

## Jalon 7 — contenu et vérifications (2026-12-16)

- Décisions du 2026-12-16 : purge des suggestions > 12 mois et des emprunts entièrement rendus depuis > 2 ans ; limite générale de 120 requêtes par minute et par IP ; refus de démarrer en production si `FRONTEND_ORIGIN` n'est pas en HTTPS ou si `LOG_LEVEL=silent`.
- T15 — `POST /api/client-errors` (`src/routes/clientErrors.js`) : publique, `Origin` exigée, schéma strict (`src/schemas/clientErrorSchemas.js`), 10 rapports par minute et par IP, texte nettoyé par `src/security/scrubText.js` (e-mails, numéros, UUID, caractères de contrôle) avant l'événement `client_error`.
- Limite générale `apiRateLimiter` montée avant la lecture du corps (429 `RATE_LIMITED`, événement `api_rate_limited`) ; l'application de test relève cette limite par défaut, un test dédié vérifie la vraie.
- `config.js` : contrôles propres à la production. `npm run db:purge` (`src/db/purge.js`, `scripts/purge.js`, rôle propriétaire, transaction, `--dry-run`).
- T16 — cas d'abus AB1 à AB18 : tous reliés à des tests (tableau « Couverture par les tests » de `docs/threat-model.md`) ; ajoutés : AB5, AB15, AB16, limite générale (AB14).
- T17 — SBOM CycloneDX 1.5 des dépendances livrées (`docs/sbom.cdx.json`, 94 composants, `npm sbom --sbom-format cyclonedx --omit dev`) ; `npm audit` : 0 vulnérabilité ; aucune dépendance backend ajoutée.
- `npm test` sur PostgreSQL 19 : **190 tests réussis, 0 ignoré** (14 nouveaux : `robustness.test.js`, `purge.test.js`, configuration de production, AB5).
- Chaîne réelle : `npm run db:purge -- --dry-run` sur la base de développement (0 et 0, rien supprimé) ; parcours Playwright du frontend contre l'API réelle ; journal du serveur sans e-mail, mot de passe, numéro national ni cookie, rapports d'erreur reçus nettoyés (« [e-mail] »).
- **Non vérifié** : configuration réelle de production (HTTPS, proxy inverse, `TRUST_PROXY`, gestionnaire de secrets) — relève du jalon 8 ; purge sur des données réellement anciennes de la base de développement (vérifiée sur base jetable).

## Jalon 6 — contenu et vérifications (2026-12-16)

- Décisions du 2026-12-16 : échec de l'IA décompté ; aucun ISBN valide = échec (503, décompté) ; contrat complété (`available` sur les livres, format de l'historique, forme du quota, 403 au bibliothécaire) ; ADR-005 accepté, OpenAI simulé uniquement.
- `src/integrations/openaiClient.js` (fetch natif, prompt système fixe, données en JSON séparé, `json_schema` strict + revalidation zod, délai `AbortSignal.timeout`, `max_completion_tokens`) ; `src/repositories/recommendationRepository.js` (historique ≤ 50, candidats ≤ 100 jamais empruntés, non retirés, avec exemplaires, catégories lues en premier ; quota glissant calculé en base) ; `src/services/recommendationService.js` ; `src/routes/recommendations.js` ; limite globale `aiRateLimiter` ; `OPENAI_*` facultatives dans `config.js` ; `AppError` accepte des champs supplémentaires (`nextAvailableAt`).
- `npm test` sur PostgreSQL 19 : **176 tests réussis, 0 ignoré** (29 nouveaux : client OpenAI simulé par un faux `fetch`, configuration, filtrage des ISBN, intégration `tests/recommendations.test.js`).
- Cas d'abus vérifiés : AB3 (10 demandes simultanées → exactement 3 × 201 et 7 × 429, rangs 1-2-3) ; AB1/AB4 (`clientId` en corps ou en paramètre → 400, historique d'un autre client invisible) ; AB5 (quota en base) ; AB6 (titre piégé absent du prompt système, transmis comme donnée JSON) ; AB7 (ISBN inventé, déjà lu, retiré ou en double écartés ; HTML, JSON tronqué ou mauvais format → 503) ; AB8 (limite globale → 503 sans décompte ni appel ; délai réellement abandonné) ; AB18 (pannes → 503 neutre). Contexte envoyé à l'IA : uniquement `history[{title, category}]` et `candidates[{isbn, title, category}]`, ni nom, ni e-mail, ni identifiant. Journal : ni prompt, ni réponse, ni donnée personnelle.
- Chaîne réelle (base de développement, API sans clé, proxy Vite) : quota et historique au format du contrat, POST → 503 `AI_UNAVAILABLE` sans décompte ; journal : `ai_unavailable` / `disabled`, aucune donnée sensible.
- `npm audit` : 0 vulnérabilité ; aucune dépendance ajoutée.
- **Non vérifié** : appel réel à OpenAI (interdit avant validation RGPD ; le respect du format par le modèle choisi reste à confirmer) ; limite globale partagée entre plusieurs instances (compteur en mémoire).

## Vérifications du jalon 3 (2026-12-15)

- `npm test` : 89 tests réussis sur une base PostgreSQL 17 jetable (conteneur Docker supprimé ensuite), dont 12 tests d'intégration d'authentification (`tests/auth.test.js`, sessions réellement stockées en base) et 11 tests d'application (`tests/app.test.js`).
- Cas d'abus couverts par les tests : AB10 (réponse strictement identique pour e-mail inconnu et mauvais mot de passe) ; AB9 (verrouillage après 5 échecs, bon mot de passe refusé pendant le verrou, déverrouillage et remise à zéro ; 429 `RATE_LIMITED` par IP) ; fixation de session (ancien cookie invalide après reconnexion) ; rejeu d'un cookie après déconnexion → 401 ; compte désactivé → session révoquée ; expiration absolue ; CSRF (`Origin` absente ou étrangère → 403) ; CORS limité à l'origine du frontend ; champ `role` injecté dans la connexion → 400 ; corps > 10 ko et JSON mal formé → 400 ; routes inconnues sous `/api` → 401 sans session ; `requireRole` → 403.
- Confidentialité : la session en base ne contient ni e-mail ni nom (seulement l'identifiant du compte et l'heure de connexion) ; aucun mot de passe, e-mail ni cookie dans le journal (vérifié par test et sur le journal du serveur réel).
- Chaîne réelle avec secrets aléatoires passés en ligne de commande (`.env` non lu) : `db:roles` → `db:migrate` (applique 003 ; relance « déjà à jour ») → `db:seed` → `node src/server.js` ; connexion, `/me`, déconnexion, rejeu du cookie copié (401), verrouillage, requête sans `Origin` (403), directement et à travers le proxy Vite.
- `npm audit` : 0 vulnérabilité.
- **Non vérifié** : la base de développement « existante » (`.env` racine vide) ; le comportement derrière un vrai proxy inverse (`TRUST_PROXY`) ; le cookie `__Host-`/`Secure` en HTTPS réel (seule la configuration est testée).

## Vérifications du jalon 2 (2026-12-15)

- `npm test` : 67 tests réussis sur une base PostgreSQL 17 jetable (conteneur Docker supprimé ensuite) ; sans `TEST_DATABASE_ADMIN_URL`, 23 tests unitaires réussis et les tests de base sont ignorés.
- Décisions du 2026-12-15 : recherche sans accents vérifiée dans les deux sens (« leonie » → « Léonie », « CÎTÉ » → « Cité ») ; migration 002 appliquée sur base vide ET sur une base déjà en 001, installée par le rôle propriétaire non superutilisateur ; le rôle de l'API utilise `unaccent()` sans pouvoir supprimer l'extension ; validation zod identique au comportement précédent (tests inchangés).
- Seed : relance sans doublon (comptages identiques), `--reset` reproduit la même base, chaque scénario du planning est présent (exemplaire disponible/emprunté, livre sans exemplaire, livre retiré, historique clôturé, client sans historique, suggestions à plusieurs livres, quota à 3/3 et à 1/3), comptes de test vérifiés avec Argon2id, numéros nationaux chiffrés puis déchiffrés, toutes les données lisibles par le rôle de l'API, domaine `example.test` uniquement.
- API catalogue : format du contrat, pagination complète sans doublon, disponibilité exacte, filtre, recherche insensible à la casse, jokers `%`/`_` neutralisés, tentative d'injection SQL sans effet (AB13), paramètres invalides → 400.
- Chaîne réelle : `db:roles` → `db:migrate` → `db:seed` (×2, puis `--reset`) ; refus en `NODE_ENV=production` et avec un mot de passe de moins de 12 caractères.
- Intégration avec le frontend : voir `STATUS.md` du frontend (contrôle via le proxy Vite réussi).
- `npm audit` : 0 vulnérabilité.
- **Non vérifié** : l'instance PostgreSQL de développement « existante ».

## Mise en route de la base (une fois par environnement)

1. Renseigner dans le `.env` racine : `DATABASE_ADMIN_URL`, `DATABASE_MIGRATION_URL`, `DATABASE_URL`, `DATA_ENCRYPTION_KEY`, `SEED_ACCOUNT_PASSWORD`, `SESSION_SECRET` (≥ 32 caractères), `FRONTEND_ORIGIN` (voir `../../.env.example`).
2. `npm run db:roles`, `npm run db:migrate`, puis `npm run db:seed`.
3. `npm run dev`, puis vérifier `GET /api/health`, `GET /api/books` et la connexion avec un compte de test (`*@example.test`, mot de passe `SEED_ACCOUNT_PASSWORD`).

## Points d'attention

- Questions ouvertes : décompte d'un essai en échec OpenAI (ADR-003) ; nécessité du numéro national et durées de conservation (ADR-006) ; MFA pour les bibliothécaires (ADR-004).
- Node ≥ 22.9 requis (option `--env-file-if-exists`), au lieu de ≥ 20 indiqué dans `docs/rules/architecture.md`.
- `argon2` : le script de compilation du paquet est bloqué par npm (`npm install-scripts`) ; le paquet fonctionne avec ses binaires précompilés, aucune approbation n'est nécessaire sous Windows/Node 26. À revérifier sur la plateforme de production.
- Le seed utilise le rôle propriétaire (`DATABASE_MIGRATION_URL`) car `--reset` exige `TRUNCATE`. Les suggestions d'un client ne sont générées que s'il n'en a aucune : relancer avec `--reset` pour recalculer les dates relatives (quota « en cours »).
- Changer `DATA_ENCRYPTION_KEY` rend illisibles les numéros déjà chiffrés : relancer `db:seed -- --reset` en développement.
- La migration 003 ajoute à `compte` le compteur d'échecs et l'échéance de verrouillage (choix « en base » du 2026-12-15 : le verrou survit au redémarrage et vaut pour toutes les instances).
- La limitation par IP est en mémoire : propre à chaque instance et remise à zéro au redémarrage. Suffisant avec une seule instance ; à revoir (magasin partagé) si l'API est répliquée. Le verrouillage par compte, lui, est en base.
- Un attaquant peut verrouiller volontairement le compte d'autrui pendant 15 min en se trompant 5 fois (déni de service ciblé, compromis accepté par AB9) ; le verrou n'est pas affiché pour ne pas révéler l'existence du compte.
- Toutes les tables sont dans la migration 001 ; la migration 002 sert à l'extension `unaccent` (et non aux suggestions, comme prévu initialement). Le serveur PostgreSQL doit fournir les extensions standard (`contrib`), présentes dans les distributions usuelles.
- `compte.mot_de_passe_hash` est obligatoire (MLD validé) ; le parcours « le client définit son mot de passe via un lien » (ADR-004) demandera une évolution du schéma.
- Le rôle applicatif a `DELETE` sur toutes les tables ; à restreindre table par table au jalon 7.
- Mot de passe provisoire des nouveaux clients : remis par le bibliothécaire ; aucun changement de mot de passe par le client n'existe encore (parcours par lien d'ADR-004 à planifier).
- Les dates « aujourd'hui » des emprunts viennent de `current_date` de PostgreSQL : le fuseau du serveur de base doit être celui de la bibliothèque (Europe/Brussels).
- Conditions de traitement des données d'OpenAI à vérifier avant tout essai avec des données réelles.
- Le cookie `SameSite=Strict` impose frontend et API sur le même site : proxy Vite en place pour le développement ; hébergement de production à décider.
