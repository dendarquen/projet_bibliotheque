# ADR-002 — PostgreSQL et MLD complété

Date : 2026-12-11 · Statut : proposé, à valider

## Contexte

Le MLD fourni dans `schema_mld_bd.docx` (Client, Livre, Auteur, Emprunt, Exemplaires, Ecrit, Concerne) doit être implémenté et complété. Il présente des redondances (`Adresse`, `Auteur_1_n_`), des dates en `VARCHAR`, distingue les titres des exemplaires et utilise le numéro national comme clé, ce qui pose un problème RGPD et d'identifiants prévisibles. Le quota de recommandations exige des calculs de dates et des transactions fiables.

## Décision

PostgreSQL ≥ 15, pilote `pg`, requêtes paramétrées uniquement, migrations SQL numérotées. Application du MLD complété décrit dans `docs/data-model.md` (clés UUID, dates typées, table `Categorie`, suppression des redondances).

## Alternatives écartées

- SQLite : simple, mais verrouillage et chiffrement au repos moins adaptés à un usage multi-utilisateur en production.
- MySQL/MariaDB : possible ; PostgreSQL retenu pour `JSONB`, `TIMESTAMPTZ`, index partiels et `FOR UPDATE`.
- ORM (Prisma, Sequelize) : dépendance lourde ; les requêtes paramétrées suffisent et restent lisibles.

## Conséquences

- Les écarts par rapport au MLD fourni doivent être validés par l'humain (voir tableau dans `docs/data-model.md`).
- Un utilisateur PostgreSQL applicatif à droits restreints est créé ; le superutilisateur n'est jamais utilisé par l'API.
