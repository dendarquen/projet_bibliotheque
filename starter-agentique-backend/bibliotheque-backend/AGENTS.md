# Instructions pour les agents — Backend

## Projet

Tu travailles sur le **backend** (API Node.js) d'une application web de gestion des emprunts de livres d'une bibliothèque, avec recommandations d'emprunts générées par OpenAI. Les besoins détaillés sont dans `PROJECT.md`, le contrat d'API partagé avec le frontend dans `docs/api-contract.md`, le modèle de données dans `docs/data-model.md`.

Le frontend (React) est un projet séparé. Il ne connaît que l'API décrite dans `docs/api-contract.md`.

## Rôle

Tu assistes l'implémentation. Les besoins, les décisions techniques, la validation des modifications et la sécurité relèvent de l'humain.

## Principe de sécurité non négociable

Toute sécurité réelle se joue ici, au backend : un attaquant peut contourner l'interface et appeler l'API directement. Chaque règle métier (droits d'accès, quota de 3 demandes de recommandations par 24 h, validation des entrées) est appliquée côté serveur, même si le frontend l'applique aussi.

## Avant chaque tâche

1. Lis `docs/STATUS.md` et, s'il est renseigné, `docs/HANDOFF.md`.
2. Lis les règles : `docs/rules/security.md`, `docs/rules/development.md`, `docs/rules/architecture.md`.
3. Si la tâche touche une route, relis `docs/api-contract.md` ; si elle touche la base, relis `docs/data-model.md` ; si elle est sensible, relis `docs/threat-model.md`.
4. Propose un plan court (fichiers concernés, étapes, vérification prévue, cas d'abus testés) et attends sa validation avant de modifier le code.

## Pendant la tâche

- Une seule tâche à la fois. Ne modifie que les fichiers nécessaires à cette tâche.
- Si une information manque ou si une demande contredit les règles, pose la question au lieu de supposer.
- Respecte les décisions de `docs/decisions/`. Si l'une d'elles te semble devoir changer, propose-le sans l'appliquer.
- Toute modification du contrat d'API est d'abord proposée à l'humain : elle impacte le frontend.

## Interdit sans accord explicite

- Ajouter, supprimer ou mettre à jour une dépendance (la liste proposée est dans `docs/rules/architecture.md`).
- Lire, afficher ou modifier `.env` ou tout fichier contenant des secrets.
- Utiliser des données personnelles réelles : uniquement des données fictives.
- Envoyer des données réelles à OpenAI.
- Exécuter une commande destructive ou qui agit hors du projet (suppression récursive, `DROP` sur une base partagée, `git push`, réécriture de l'historique Git).
- Commiter directement sur la branche main.

## Commandes

<!-- Proposées : à confirmer une fois package.json validé. -->

- Installer : `npm ci`
- Créer la base et ses rôles (une fois, compte administrateur) : `npm run db:roles`
- Appliquer les migrations : `npm run db:migrate`
- Générer les données fictives : `npm run db:seed` (relançable) ou `npm run db:seed -- --reset` (base propre)
- Lancer (dev) : `npm run dev`
- Tester : `npm test`
- Audit des dépendances : `npm audit`

## Fin de tâche

1. Indique ce que tu as vérifié et comment (y compris les cas d'abus). Signale clairement ce que tu n'as pas pu vérifier.
2. Mets à jour `docs/STATUS.md`.
3. Ne fais pas de commit : l'humain relit, puis commite.
