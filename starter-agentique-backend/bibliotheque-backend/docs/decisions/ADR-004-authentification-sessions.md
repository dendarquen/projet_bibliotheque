# ADR-004 — Authentification par sessions serveur et table Compte

Date : 2026-12-11 · Statut : proposé, à valider

## Contexte

Le MLD ne prévoit aucune authentification. Or l'application distingue des clients (accès à leurs seules données) et des bibliothécaires (gestion), et doit protéger les données personnelles (A01, A07). Le frontend ne doit stocker aucune donnée sensible dans le navigateur.

## Décision

- Table `Compte` (e-mail, hash Argon2id, rôle `client`/`bibliothecaire`, lien facultatif vers `Client`).
- Sessions côté serveur (`express-session` + stockage PostgreSQL), cookie `HttpOnly`, `Secure`, `SameSite=Strict`, régénéré à la connexion, détruit à la déconnexion ; expiration d'inactivité 30 min, absolue 8 h.
- Comptes créés par le bibliothécaire ; le client définit son mot de passe via un lien à usage unique (tâche ultérieure).

## Alternatives écartées

- JWT stocké dans `localStorage` : lisible par un script en cas de XSS, révocation difficile.
- JWT en cookie : révocation à la déconnexion plus complexe qu'une session serveur, sans bénéfice ici (une seule API).
- Authentification déléguée (OAuth/OIDC) : pertinente à terme, hors périmètre de cette version.

## Conséquences

- Protection CSRF par `SameSite=Strict` et vérification de l'en-tête `Origin`.
- Frontend et API doivent partager le même site (ou un proxy) pour que le cookie `SameSite=Strict` soit envoyé.
- Authentification multifacteur pour les bibliothécaires : recommandée, décision à prendre.
