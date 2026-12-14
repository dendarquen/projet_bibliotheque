# Règles de sécurité — Frontend

Principe : **toute sécurité réelle se joue au backend**. Le frontend apporte du confort et une défense en profondeur ; un attaquant peut contourner l'interface et appeler l'API directement. Aucune règle (droits, quota de recommandations, validation) ne repose uniquement sur le frontend.

## Secrets

- Aucun secret dans le code client : tout ce qui est livré au navigateur est public, y compris les variables `VITE_*`.
- La clé OpenAI n'existe que côté backend ; le frontend n'appelle jamais `api.openai.com`.
- `.env` est listé dans `.gitignore`, n'est jamais commité ni lu par un agent ; `.env.example` sans valeur réelle.
- Un secret exposé (commité, affiché, collé dans une conversation) est considéré comme compromis : il est révoqué puis remplacé.

## Données

- Uniquement des données fictives dans le projet, les tests, les maquettes et les demandes faites aux agents.
- Aucune donnée sensible dans `localStorage`, `sessionStorage`, IndexedDB, l'URL ou la console.
- Afficher le minimum de données personnelles nécessaire à chaque écran (RGPD).

## A01 — Contrôle d'accès

- Masquer un bouton ou une route ne protège rien : c'est un confort d'interface.
- Pas d'identifiant prévisible dans les URL (utiliser les UUID renvoyés par l'API ; jamais le numéro national).
- Les données du client connecté passent par les routes `/api/me/...`, sans identifiant dans l'URL.

## A02 — Configuration

- En-têtes de sécurité servis avec l'application (ADR-003) : `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `frame-ancestors 'none'`, `Strict-Transport-Security` en production.
- Pas de source maps publiques en production ; aucun mode debug activé.

## A03 — Dépendances

- Aucune dépendance ajoutée sans validation humaine ; en limiter le nombre.
- Avant d'en accepter une : vérifier qu'elle existe sous ce nom exact, qu'elle est maintenue et réellement nécessaire.
- `package-lock.json` commité, installation par `npm ci`, `npm audit` régulier (aucune vulnérabilité haute ou critique).

## A04 — Cryptographie

- Tout servir en HTTPS en production ; aucune ressource en HTTP.
- Ne jamais stocker de données sensibles dans le navigateur.

## A05 — Injection (XSS)

- Toute donnée (saisie utilisateur, réponse API, texte produit par l'IA) est insérée comme du texte : JSX `{valeur}` ou `textContent`.
- Interdit : `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`.
- Les liens construits à partir de données n'acceptent que `https:` ou des chemins internes (pas de `javascript:`).
- CSP stricte sans `unsafe-inline` ni `unsafe-eval` pour les scripts.

## A06 — Conception

- Ne jamais compter sur une limite appliquée seulement dans l'interface (ex. compteur de 3 recommandations) : l'interface affiche ce que renvoie l'API.
- Désactiver les boutons pendant une requête pour éviter les doubles envois (confort, pas sécurité).

## A07 — Authentification

- Formulaires compatibles avec les gestionnaires de mots de passe (`autocomplete`, `type="password"`, collage autorisé).
- Session portée par un cookie `HttpOnly`, `Secure`, `SameSite=Strict` posé par le backend ; le frontend ne lit ni ne stocke aucun jeton.
- Requêtes API avec `credentials: "include"`.

## A08 — Intégrité

- Ne pas faire confiance à l'état stocké côté client (rôle, quota) : il est toujours relu depuis l'API.
- Aucun script tiers via CDN ; si inévitable, attribut `integrity` (SRI) et `crossorigin` obligatoires.

## A09 — Journalisation

- Remonter les erreurs côté client à `POST /api/client-errors`, sans données sensibles (message tronqué, chemin sans paramètres de requête).
- Aucun `console.log` de données utilisateur ou de réponses API en production.

## A10 — Situations anormales

- Afficher un message d'erreur neutre ; jamais le contenu brut d'une erreur API ou d'une exception.
- Gérer les réponses inattendues (non-JSON, champs absents, délai dépassé) sans planter ; Error Boundary global.
