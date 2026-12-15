# État du projet — Backend

Dernière mise à jour : 2026-12-15

## En cours

- [ ] Jalon 2 (PLANNING_IMPLEMENTATION.md) : code écrit et vérifié sur une base jetable ; **feu vert humain attendu** après `npm run db:seed` sur la base de développement.
- [ ] Validation par l'humain des ADR-001, ADR-004 à ADR-006 et du contrat d'API (ADR-002, ADR-003 et MLD complété validés le 2026-12-14 ; catalogue public validé le 2026-12-15)

## À faire

- [ ] T2 (suite) — Helmet, CORS restreint à `FRONTEND_ORIGIN` (jalon 3)
- [ ] T3 — Logger JSON avec masquage des champs sensibles + identifiant de requête (F7)
- [ ] T5 — Connexion/déconnexion, sessions, limitation des échecs (F1) — table `compte`, `hashPassword`/`verifyPassword` et comptes de test prêts
- [ ] T6 — Middlewares `requireAuth` / `requireRole`, vérification `Origin` (F1)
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
- [x] T1 — Dépendances validées et installées : `express`, `pg`, `argon2`, `zod` (validés le 2026-12-15) ; `supertest` (dev).
- [x] T2 (socle) — `config.js` (validation), limite de corps 10 ko, gestionnaire d'erreurs au format du contrat, `GET /api/health`, arrêt si la base est injoignable
- [x] T4 — Migrations `001_schema_initial.sql` (jalon 1) et `002_recherche_sans_accents.sql` (extension `unaccent`, décision du 2026-12-15), jeu de données fictif reproductible `npm run db:seed` (jalon 2)
- [x] T7 (partiel) — `GET /api/categories` et `GET /api/books` publics : recherche titre/auteur insensible à la casse et aux accents, filtre catégorie, pagination, disponibilité, livres retirés exclus, paramètres validés par un schéma zod strict (`src/schemas/`)
- [x] Outils base : `db:roles`, `db:migrate`, `db:seed` (relançable sans doublon ; `--reset` pour une base propre ; interdit en production)
- [x] Sécurité : `src/security/password.js` (Argon2id, profil OWASP) et `src/security/fieldCrypto.js` (AES-256-GCM + empreinte HMAC-SHA-256, sous-clés dérivées par HKDF)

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

1. Renseigner dans le `.env` racine : `DATABASE_ADMIN_URL`, `DATABASE_MIGRATION_URL`, `DATABASE_URL`, `DATA_ENCRYPTION_KEY`, `SEED_ACCOUNT_PASSWORD` (voir `../../.env.example`).
2. `npm run db:roles`, `npm run db:migrate`, puis `npm run db:seed`.
3. `npm run dev`, puis vérifier `GET /api/health` et `GET /api/books`.

## Points d'attention

- Questions ouvertes : décompte d'un essai en échec OpenAI (ADR-003) ; nécessité du numéro national et durées de conservation (ADR-006) ; MFA pour les bibliothécaires (ADR-004).
- Node ≥ 22.9 requis (option `--env-file-if-exists`), au lieu de ≥ 20 indiqué dans `docs/rules/architecture.md`.
- `argon2` : le script de compilation du paquet est bloqué par npm (`npm install-scripts`) ; le paquet fonctionne avec ses binaires précompilés, aucune approbation n'est nécessaire sous Windows/Node 26. À revérifier sur la plateforme de production.
- Le seed utilise le rôle propriétaire (`DATABASE_MIGRATION_URL`) car `--reset` exige `TRUNCATE`. Les suggestions d'un client ne sont générées que s'il n'en a aucune : relancer avec `--reset` pour recalculer les dates relatives (quota « en cours »).
- Changer `DATA_ENCRYPTION_KEY` rend illisibles les numéros déjà chiffrés : relancer `db:seed -- --reset` en développement.
- Toutes les tables sont dans la migration 001 ; la migration 002 sert à l'extension `unaccent` (et non aux suggestions, comme prévu initialement). Le serveur PostgreSQL doit fournir les extensions standard (`contrib`), présentes dans les distributions usuelles.
- `compte.mot_de_passe_hash` est obligatoire (MLD validé) ; le parcours « le client définit son mot de passe via un lien » (ADR-004) demandera une évolution du schéma.
- Le rôle applicatif a `DELETE` sur toutes les tables ; à restreindre table par table au jalon 7.
- Conditions de traitement des données d'OpenAI à vérifier avant tout essai avec des données réelles.
- Le cookie `SameSite=Strict` impose frontend et API sur le même site : proxy Vite en place pour le développement ; hébergement de production à décider.
