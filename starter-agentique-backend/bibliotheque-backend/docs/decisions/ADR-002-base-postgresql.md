# ADR-002 — PostgreSQL et MLD complété

Date : 2026-12-11 · Statut : accepté (validé par l'humain le 2026-12-14)

## Contexte

Le MLD fourni dans `schema_mld_bd.pdf` (Client, Livre, Auteur, Emprunt, Exemplaires, Suggestions, Ecrit, Concerne, Associer) doit être implémenté et complété. Il présente des redondances (`Adresse`, `Auteur_1_n_`), des dates en `VARCHAR`, distingue les titres de leurs exemplaires et utilise le numéro national comme clé, ce qui pose un problème RGPD et d'identifiants prévisibles. Le quota de recommandations exige des calculs de dates et des transactions fiables.

## Décision

PostgreSQL ≥ 15, pilote `pg`, requêtes paramétrées uniquement, migrations SQL numérotées. Application du MLD complété décrit dans `docs/data-model.md` (clés UUID, dates typées, table `Categorie`, suppression des redondances).

## Alternatives écartées

- SQLite : simple, mais verrouillage et chiffrement au repos moins adaptés à un usage multi-utilisateur en production.
- MySQL/MariaDB : possible ; PostgreSQL retenu pour `JSONB`, `TIMESTAMPTZ`, index partiels et `FOR UPDATE`.
- ORM (Prisma, Sequelize) : dépendance lourde ; les requêtes paramétrées suffisent et restent lisibles.

## Conséquences

- Les écarts par rapport au MLD fourni ont été validés par l'humain le 2026-12-14 (voir tableau dans `docs/data-model.md`).
- Un utilisateur PostgreSQL applicatif à droits restreints est créé ; le superutilisateur n'est jamais utilisé par l'API.
- Versions vérifiées : 17 (base jetable, jalons 1 à 3) et 19 (instance locale de développement, jalons 1 à 5, le 2026-12-15).
- Depuis PostgreSQL 18, une suppression bloquée par une clé `ON DELETE RESTRICT` renvoie le code 23001 (et non plus 23503) : l'API traite les deux comme un conflit (409).
