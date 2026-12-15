# Contrat d'API (partagé backend / frontend)

Statut : **proposé — à valider**. Ce fichier est identique dans les deux projets ; toute modification est faite dans les deux et validée par l'humain.

## Conventions

- Préfixe : `/api`. Format : JSON (`Content-Type: application/json`), UTF-8.
- Authentification : cookie de session `HttpOnly` posé par le backend. Le frontend envoie ses requêtes avec `credentials: "include"` et ne manipule jamais le cookie.
- Requêtes modifiantes (POST, PUT, PATCH, DELETE) : l'en-tête `Origin` doit correspondre à l'origine du frontend ; absent ou différent → 403 `FORBIDDEN` (protection CSRF, en plus du cookie `SameSite=Strict`).
- Identifiants exposés : UUID opaques (clients, emprunts, auteurs). Les suggestions sont identifiées par leur entier `id_suggestion` ; les livres par leur ISBN. Le numéro national n'est jamais un identifiant d'API.
- Pagination : `?page=1&pageSize=20` (`pageSize` ≤ 100). Réponse : `{ "items": [...], "page": 1, "pageSize": 20, "total": 134 }`.
- Dates : ISO 8601 (`2026-12-11` ou `2026-12-11T14:03:00Z`).

### Format d'erreur unique

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Message lisible, sans détail technique.", "fields": { "email": "Format invalide." } } }
```

| HTTP | `code` | Usage |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Entrée invalide (`fields` facultatif) |
| 401 | `UNAUTHENTICATED` | Pas de session valide |
| 403 | `FORBIDDEN` | Rôle insuffisant, ou origine de requête refusée |
| 404 | `NOT_FOUND` | Inexistant **ou** appartenant à un autre utilisateur |
| 409 | `CONFLICT` | Aucun exemplaire disponible, suppression impossible… |
| 422 | `NO_LOAN_HISTORY` | Recommandation impossible : aucun emprunt |
| 429 | `RATE_LIMITED` / `QUOTA_EXCEEDED` | Trop de tentatives de connexion depuis la même adresse IP / quota de recommandations atteint |
| 500 | `INTERNAL_ERROR` | Erreur inattendue (message générique) |
| 503 | `AI_UNAVAILABLE` | OpenAI indisponible ou délai dépassé |

## Routes publiques (sans session)

| Méthode | Route | Description |
|---|---|---|
| GET | `/api/health` | `{ "status": "ok" }` — aucune information de version ni de configuration |
| POST | `/api/auth/login` | Corps `{ email, password }` → 200 `{ user }` + cookie ; 401 `Identifiants incorrects.` identique pour e-mail inconnu, mauvais mot de passe, compte verrouillé (5 échecs → 15 min) ou désactivé ; 429 `RATE_LIMITED` si trop de tentatives depuis la même IP |
| GET | `/api/categories`, `/api/books`, `/api/books/:isbn`, `/api/authors` | Consultation du catalogue (voir « Catalogue »), en lecture seule |

Pourquoi la consultation du catalogue est publique (décision du 2026-12-15) : elle ne contient aucune donnée personnelle, et toute modification reste réservée au bibliothécaire. Les livres retirés n'y apparaissent pas.

## Session

| Méthode | Route | Rôle | Description |
|---|---|---|---|
| POST | `/api/auth/logout` | tous | Invalide la session → 204 |
| GET | `/api/auth/me` | tous | `{ "user": { "id", "role", "firstName" } }` ; `role` vaut `client` ou `bibliothecaire` ; `firstName` vaut `null` pour un bibliothécaire |

Session : expiration après 30 min d'inactivité et au plus tard 8 h après la connexion ; un compte désactivé perd sa session à la requête suivante (401). Toute route `/api` non publique répond 401 sans session, même si elle n'existe pas (refus par défaut).

## Catalogue

| Méthode | Route | Rôle | Description |
|---|---|---|---|
| GET | `/api/categories` | public | Liste triée par nom : `{ "items": [{ "id": 1, "name": "Roman" }] }` |
| GET | `/api/books?q=&category=&page=&pageSize=` | public | Livres non retirés, paginés, triés par titre : `{ isbn, title, category, authors[], available }`. `q` (≤ 100 caractères) cherche dans le titre et le nom des auteurs ; `category` est l'`id` d'une catégorie ; `available` vaut `true` si au moins un exemplaire est disponible. Paramètre inconnu ou invalide → 400 |
| GET | `/api/books/:isbn` | public | Détail d'un livre |
| POST | `/api/books` | bibliothécaire | Crée `{ isbn, title, categoryId, authorIds[] }` |
| PUT | `/api/books/:isbn` | bibliothécaire | Modifie |
| DELETE | `/api/books/:isbn` | bibliothécaire | Retire (409 si emprunts liés → marqué retiré) |
| GET | `/api/books/:isbn/copies` | bibliothécaire | Liste les exemplaires et leur disponibilité |
| POST | `/api/books/:isbn/copies` | bibliothécaire | Crée `{ copyNumber, publisher }` |
| GET | `/api/authors?q=` | public | Auteurs |
| POST | `/api/authors` | bibliothécaire | Crée `{ lastName, firstName }` |
| PUT | `/api/authors/:id` | bibliothécaire | Modifie |

## Clients (bibliothécaire)

| Méthode | Route | Description |
|---|---|---|
| GET | `/api/clients?q=&page=` | Liste paginée `{ id, lastName, firstName, email, city }` (sans numéro national) |
| GET | `/api/clients/:id` | Détail ; numéro national masqué (`"••••••••-123"`) |
| POST | `/api/clients` | Crée la fiche et le compte client `{ nationalNumber, lastName, firstName, street, number, postalCode, city, email }` |
| PUT | `/api/clients/:id` | Modifie |

## Emprunts

| Méthode | Route | Rôle | Description |
|---|---|---|---|
| GET | `/api/loans?status=open\|closed&page=` | bibliothécaire | Tous les emprunts |
| POST | `/api/loans` | bibliothécaire | `{ isbn, clientId, loanDate }` → 201 ; sélectionne un exemplaire disponible ; 409 si aucun exemplaire disponible |
| PATCH | `/api/loans/:id/return` | bibliothécaire | `{ returnDate }` → 200 ; met à jour `Concerne.Date_Retour` |
| GET | `/api/me/loans?page=` | client | Ses propres emprunts `{ id, isbn, copyNumber, title, category, loanDate, returnDate }` |

## Recommandations (client)

| Méthode | Route | Description |
|---|---|---|
| GET | `/api/me/recommendations/quota` | `{ "used": 1, "remaining": 2, "limit": 3, "nextAvailableAt": null }` |
| POST | `/api/me/recommendations` | Corps vide. 201 → suggestion ; 422 `NO_LOAN_HISTORY` ; 429 `QUOTA_EXCEEDED` ; 503 `AI_UNAVAILABLE` |
| GET | `/api/me/recommendations?page=` | Historique de ses suggestions ; chaque entrée contient ses livres liés par `Associer` |

Réponse 201 :

```json
{
  "suggestion": {
    "id": 42,
    "createdAt": "2026-12-14T14:03:00Z",
    "attempt": 2,
    "remaining": 1,
    "books": [
      { "isbn": "9782070000000", "title": "…", "category": "Policier", "authors": ["…"], "reason": "Courte justification" }
    ]
  }
}
```

La justification `reason` n'est renvoyée que dans la réponse 201 : la relation `Associer (#ISBN, #id_suggestion)` du MLD ne la stocke pas, l'historique (`GET /api/me/recommendations`) renvoie donc les livres sans `reason`.

Réponse 429 :

```json
{ "error": { "code": "QUOTA_EXCEEDED", "message": "Vous avez atteint la limite de 3 demandes sur 24 heures. Merci de patienter.", "nextAvailableAt": "2026-12-12T09:15:00Z" } }
```

## Remontée d'erreurs du frontend

| Méthode | Route | Rôle | Description |
|---|---|---|---|
| POST | `/api/client-errors` | tous (session facultative) | `{ message (≤ 500), page (chemin sans paramètres), timestamp }` → 204. Débit limité. Aucune donnée personnelle. |
