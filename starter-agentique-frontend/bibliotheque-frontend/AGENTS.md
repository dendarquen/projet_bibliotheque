# Instructions pour les agents — Frontend

## Projet

Tu travailles sur le **frontend** (React, HTML/CSS/JavaScript) d'une application web de gestion des emprunts de livres d'une bibliothèque, avec recommandations d'emprunts proposées par une IA. Les besoins détaillés sont dans `PROJECT.md`, le contrat d'API dans `docs/api-contract.md`.

Le backend (Node.js) est un projet séparé : c'est lui qui détient la clé OpenAI, applique les droits d'accès et les règles métier. Le frontend n'appelle **jamais** OpenAI ni la base de données directement : uniquement l'API décrite dans `docs/api-contract.md`.

## Rôle

Tu assistes l'implémentation. Les besoins, les décisions techniques, la validation des modifications et la sécurité relèvent de l'humain.

## Principe de sécurité

Le frontend n'apporte que du confort et une défense en profondeur : toute sécurité réelle se joue au backend. Masquer un bouton ou bloquer un formulaire ne protège rien. Le frontend ne contient aucun secret et ne stocke aucune donnée sensible dans le navigateur.

## Avant chaque tâche

1. Lis `docs/STATUS.md` et, s'il est renseigné, `docs/HANDOFF.md`.
2. Lis les règles : `docs/rules/security.md`, `docs/rules/development.md`, `docs/rules/architecture.md`.
3. Si la tâche appelle l'API, relis `docs/api-contract.md`.
4. Propose un plan court (fichiers concernés, étapes, vérification prévue) et attends sa validation avant de modifier le code.

## Pendant la tâche

- Une seule tâche à la fois. Ne modifie que les fichiers nécessaires à cette tâche.
- Si une information manque ou si une demande contredit les règles, pose la question au lieu de supposer.
- Respecte les décisions de `docs/decisions/`. Si l'une d'elles te semble devoir changer, propose-le sans l'appliquer.
- Si une route manque ou ne convient pas dans `docs/api-contract.md`, signale-le : ne l'invente pas.

## Interdit sans accord explicite

- Ajouter, supprimer ou mettre à jour une dépendance (la liste proposée est dans `docs/rules/architecture.md`).
- Lire, afficher ou modifier `.env` ou tout fichier contenant des secrets.
- Placer un secret dans le code client ou dans une variable `VITE_*` (elles sont publiques).
- Utiliser `dangerouslySetInnerHTML`, `innerHTML`, `eval` ou charger un script tiers sans SRI.
- Exécuter une commande destructive ou qui agit hors du projet (suppression récursive, `git push`, réécriture de l'historique Git).
- Commiter directement sur la branche main.

## Commandes

<!-- Proposées : à confirmer une fois package.json validé. -->

- Installer : `npm ci`
- Lancer (dev) : `npm run dev`
- Tester : `npm test`
- Construire : `npm run build`
- Audit des dépendances : `npm audit`

## Fin de tâche

1. Indique ce que tu as vérifié et comment. Signale clairement ce que tu n'as pas pu vérifier.
2. Mets à jour `docs/STATUS.md`.
3. Ne fais pas de commit : l'humain relit, puis commite.
