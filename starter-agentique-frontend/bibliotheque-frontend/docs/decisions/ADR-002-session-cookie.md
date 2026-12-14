# ADR-002 — Session par cookie HttpOnly, aucun stockage sensible côté navigateur

Date : 2026-12-11 · Statut : proposé, à valider (aligné sur l'ADR-004 du backend)

## Contexte

Les clients et bibliothécaires doivent être authentifiés. Un jeton lisible par JavaScript peut être volé en cas de XSS. Les règles imposent de ne jamais stocker de données sensibles dans le navigateur et de ne pas faire confiance à l'état client.

## Décision

- Le backend pose un cookie de session `HttpOnly`, `Secure`, `SameSite=Strict` ; le frontend ne le lit pas.
- Tous les appels utilisent `fetch(..., { credentials: "include" })`.
- L'utilisateur courant (rôle, prénom) est conservé en mémoire (contexte React) et relu via `GET /api/auth/me` au chargement.
- Rien dans `localStorage`/`sessionStorage`, hormis des préférences non sensibles (ex. thème) si besoin.

## Alternatives écartées

- JWT dans `localStorage` : exposé au vol par XSS.
- Rôle stocké côté client et utilisé pour décider des droits : contournable.

## Conséquences

- Frontend et API doivent être servis sur le même site : proxy Vite en développement (`/api` → backend), même domaine ou reverse proxy en production.
- Un rechargement de page déclenche un appel à `/api/auth/me`.
