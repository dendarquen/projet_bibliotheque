# État du projet — Backend

Dernière mise à jour : 2026-12-15

## En cours

- [ ] Jalon 3 (PLANNING_IMPLEMENTATION.md) — API de base et parcours d'authentification : code écrit et vérifié sur une base jetable ; **relecture et feu vert humain attendus** avant le jalon 4.
- [ ] Validation par l'humain des ADR-001, ADR-004 à ADR-006 et du contrat d'API (ADR-002, ADR-003 et MLD complété validés le 2026-12-14 ; catalogue public validé le 2026-12-15)

## À faire

- [ ] T7 (suite) — `GET /api/books/:isbn` et `GET /api/authors` (publics, jalon 4)
- [ ] T8 — Gestion des livres et auteurs par le bibliothécaire (F3)
- [ ] T9 — Gestion des clients (F4) — chiffrement et empreinte du numéro national prêts (`src/security/fieldCrypto.js`)
- [ ] T10 — Emprunts et retours, emprunts du client connecté (F5)
- [ ] T11 — Historique des suggestions et quota (F6) — tables `suggestions` et `associer` créées par la migration 001
- [ ] T12 — Service de quota (transaction + verrou) et `GET /api/me/recommendations/quota` (F6)
- [ ] T13 — Client OpenAI (fetch, timeout, schéma de réponse) avec mock pour les tests (F6)
- [ ] T14 — `POST /api/me/recommendations` et historique (F6)
- [ ] T15 — `POST /api/client-errors` (F7)
- [ ] T16 — Tests des cas d'abus AB1–AB18 de `docs/threat-model.md`
- [ ] T17 — SBOM, `npm audit`, revue de configuration de production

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
- Conditions de traitement des données d'OpenAI à vérifier avant tout essai avec des données réelles.
- Le cookie `SameSite=Strict` impose frontend et API sur le même site : proxy Vite en place pour le développement ; hébergement de production à décider.
