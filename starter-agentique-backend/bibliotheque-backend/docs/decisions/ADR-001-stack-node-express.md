# ADR-001 — Node.js et Express pour l'API

Date : 2026-12-11 · Statut : proposé, à valider

## Contexte

Le cahier des charges impose Node.js côté serveur et laisse le choix du framework. L'API doit être simple à relire, bien documentée et disposer de middlewares de sécurité éprouvés (en-têtes, CORS, limitation de débit, sessions).

## Décision

Express (version 5) en JavaScript, modules ES, sur Node.js LTS ≥ 20.

## Alternatives écartées

- Fastify : performant et validation intégrée, mais écosystème de sécurité moins familier pour l'équipe et le contexte pédagogique.
- NestJS : structure lourde (décorateurs, TypeScript obligatoire) disproportionnée pour ce périmètre.
- TypeScript : apporte un typage utile mais ajoute une chaîne de build ; à reconsidérer si le projet grandit.

## Conséquences

- Les protections ne sont pas intégrées par défaut : Helmet, CORS, limitation de débit et validation doivent être ajoutés explicitement (voir `docs/rules/architecture.md`).
- Le gestionnaire d'erreurs centralisé est un middleware à 4 arguments placé en dernier.
