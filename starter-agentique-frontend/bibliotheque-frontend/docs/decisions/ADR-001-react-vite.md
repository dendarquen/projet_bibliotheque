# ADR-001 — React avec Vite

Date : 2026-12-11 · Statut : proposé, à valider

## Contexte

Le cahier des charges impose une interface HTML/CSS/JavaScript et cite React pour le frontend. L'outil de build doit rester léger et limiter les dépendances (A03).

## Décision

React avec Vite, en JavaScript (modules ES), application monopage. Routage par `react-router-dom`.

## Alternatives écartées

- Create React App : abandonné, dépendances lourdes et obsolètes.
- Next.js : rendu serveur inutile ici, ajoute un second serveur Node à sécuriser.
- TypeScript : utile mais ajoute une couche ; à reconsidérer si le projet grandit.

## Conséquences

- JSX échappe les valeurs par défaut (protection XSS) tant que `dangerouslySetInnerHTML` n'est pas utilisé.
- Les variables `VITE_*` sont intégrées au bundle : jamais de secret.
