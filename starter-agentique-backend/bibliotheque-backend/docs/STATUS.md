# État du projet — Backend

Dernière mise à jour : 2026-12-14

## En cours

- [ ] Validation par l'humain des ADR-001, ADR-004 à ADR-006 et du contrat d'API (ADR-002, ADR-003 et MLD complété validés le 2026-12-14)

## À faire

- [ ] T1 — Valider la liste des dépendances, créer `package.json` et le fichier de verrouillage (—)
- [ ] T2 — Squelette Express : `config.js` (validation des variables), Helmet, CORS, limite de corps, gestionnaire d'erreurs, `GET /api/health` (F7)
- [ ] T3 — Logger JSON avec masquage des champs sensibles + identifiant de requête (F7)
- [ ] T4 — Migration 001 : schéma initial du MLD complété + jeu de données fictif (F2–F5)
- [ ] T5 — Table `Compte`, hachage Argon2id, connexion/déconnexion, sessions, limitation des échecs (F1)
- [ ] T6 — Middlewares `requireAuth` / `requireRole`, vérification `Origin` (F1)
- [ ] T7 — Lecture du catalogue paginée et filtrée (F2)
- [ ] T8 — Gestion des livres et auteurs par le bibliothécaire (F3)
- [ ] T9 — Gestion des clients avec chiffrement du numéro national (F4)
- [ ] T10 — Emprunts et retours, emprunts du client connecté (F5)
- [ ] T11 — Migration 002 : table `Suggestions` et relation `Associer` vers les livres proposés, historique et quota (F6)
- [ ] T12 — Service de quota (transaction + verrou) et `GET /api/me/recommendations/quota` (F6)
- [ ] T13 — Client OpenAI (fetch, timeout, schéma de réponse) avec mock pour les tests (F6)
- [ ] T14 — `POST /api/me/recommendations` et historique (F6)
- [ ] T15 — `POST /api/client-errors` (F7)
- [ ] T16 — Tests des cas d'abus AB1–AB18 de `docs/threat-model.md`
- [ ] T17 — SBOM, `npm audit`, revue de configuration de production

## Terminé

- [x] Starter documentaire backend (PROJECT, règles, ADR, contrat d'API, modèle de données, menaces)

## Points d'attention

- Questions ouvertes : décompte d'un essai en échec OpenAI (ADR-003) ; nécessité du numéro national et durées de conservation (ADR-006) ; MFA pour les bibliothécaires (ADR-004).
- Les écarts avec le MLD fourni dans `schema_mld_bd.pdf` (`docs/data-model.md`) ont été validés le 2026-12-14 : T4 peut démarrer.
- 2026-12-14 : documentation réalignée sur la nouvelle version de `schema_mld_bd.pdf` (9 relations : ajout de `Exemplaires`, `Concerne`, `Suggestions`, `Associer` ; `nombre_demande_suggestion` en `INT`).
- Conditions de traitement des données d'OpenAI à vérifier avant tout essai avec des données réelles.
- Le cookie `SameSite=Strict` impose frontend et API sur le même site (ou proxy de développement Vite) : à confirmer avec le projet frontend.
