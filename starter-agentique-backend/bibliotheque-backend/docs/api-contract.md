# Contrat d'API (partagé backend / frontend)

Statut : **proposé — à valider**. Ce fichier est identique dans les deux projets ; toute modification est faite dans les deux et validée par l'humain.

## Conventions

- Préfixe : `/api`. Format : JSON (`Content-Type: application/json`), UTF-8.
- Authentification : cookie de session `HttpOnly` posé par le backend. Le frontend envoie ses requêtes avec `credentials: "include"` et ne manipule jamais le cookie.
- Requêtes modifiantes (POST, PUT, PATCH, DELETE) : l'en-tête `Origin` doit correspondre à l'origine du frontend ; absent ou différent → 403 `FORBIDDEN` (protection CSRF, en plus du cookie `SameSite=Strict`).
- Identifiants exposés : UUID opaques (clients, emprunts, auteurs, listes de souhaits, réservations). Les suggestions sont identifiées par leur entier `id_suggestion` ; les livres par leur ISBN. Le numéro national n'est jamais un identifiant d'API.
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
| 401 | `TEMPORARY_PASSWORD_EXPIRED` | Connexion avec le **bon** mot de passe provisoire, mais expiré (ajouté le 2026-12-21) |
| 403 | `FORBIDDEN` | Rôle insuffisant, ou origine de requête refusée |
| 403 | `MFA_SETUP_REQUIRED` | Bibliothécaire : activer la double authentification avant toute autre action (ajouté le 2026-12-21) |
| 403 | `PASSWORD_CHANGE_REQUIRED` | Mot de passe provisoire : choisir son mot de passe avant toute autre action (ajouté le 2026-12-21) |
| 404 | `NOT_FOUND` | Inexistant **ou** appartenant à un autre utilisateur |
| 409 | `CONFLICT` | Aucun exemplaire disponible, suppression impossible… |
| 422 | `NO_LOAN_HISTORY` | Recommandation impossible : aucun emprunt |
| 429 | `RATE_LIMITED` / `QUOTA_EXCEEDED` | Trop de requêtes depuis la même adresse IP (connexion : 20 / 15 min ; toute l'API : 120 / min ; remontée d'erreurs : 10 / min) / quota de recommandations ou de listes de souhaits atteint |
| 500 | `INTERNAL_ERROR` | Erreur inattendue (message générique) |
| 503 | `AI_UNAVAILABLE` | Service de recommandation indisponible : OpenAI en panne ou trop lent, réponse inutilisable, service non configuré ou saturé |

## Routes publiques (sans session)

| Méthode | Route | Description |
|---|---|---|
| GET | `/api/health` | `{ "status": "ok" }` — aucune information de version ni de configuration |
| POST | `/api/auth/login` | Corps `{ email, password }` → 200 `{ user }` + cookie ; 401 `Identifiants incorrects.` identique pour e-mail inconnu, mauvais mot de passe, compte verrouillé (5 échecs → 15 min) ou désactivé ; 401 `TEMPORARY_PASSWORD_EXPIRED` si le mot de passe est juste mais provisoire et expiré (message : s'adresser au guichet) ; 429 `RATE_LIMITED` si trop de tentatives depuis la même IP. **Bibliothécaire avec double authentification active** : 200 `{ "mfaRequired": true }`, sans `user` ; la session est seulement « en attente » (aucune route protégée accessible) jusqu'à `POST /api/auth/login/mfa` |
| POST | `/api/auth/login/mfa` | Ajouté le 2026-12-21. Second facteur, dans les **5 minutes** qui suivent le mot de passe : corps `{ code }` = code à 6 chiffres de l'application d'authentification, ou code de secours (`ABCDE-FGHJK`, casse, espaces et tirets tolérés). Juste → 200 `{ user }` + nouveau cookie de session (et `recoveryCodesLeft` si un code de secours a servi). Faux, déjà utilisé ou rejoué → 400 (`fields.code`), compté comme un échec de connexion : au 5ᵉ (le mot de passe juste ne remet pas le compteur à zéro), compte verrouillé 15 min et session fermée → 401. Pas de connexion en attente, délai dépassé → 401. Même limite par IP que la connexion |
| GET | `/api/categories`, `/api/books`, `/api/books/:isbn`, `/api/authors`, `/api/authors/:id` | Consultation du catalogue (voir « Catalogue »), en lecture seule. Avec `includeRetired`, `/api/books` et `/api/books/:isbn` deviennent des routes bibliothécaire (401 sans session, 403 pour un client) |

Pourquoi la consultation du catalogue est publique (décision du 2026-12-15) : elle ne contient aucune donnée personnelle, et toute modification reste réservée au bibliothécaire. Les livres retirés n'y apparaissent pas.

## Session

| Méthode | Route | Rôle | Description |
|---|---|---|---|
| POST | `/api/auth/logout` | tous | Invalide la session → 204 |
| GET | `/api/auth/me` | tous | `{ "user": { "id", "role", "firstName", "mustChangePassword" } }` ; `role` vaut `client` ou `bibliothecaire` ; `firstName` vaut `null` pour un bibliothécaire ; `mustChangePassword` vaut `true` tant que le mot de passe est provisoire ; `mfaSetupRequired` vaut `true` pour un bibliothécaire dont la double authentification n'est pas encore activée (même objet `user` dans les réponses de connexion) |
| POST | `/api/auth/password` | tous | Ajouté le 2026-12-21. Corps `{ currentPassword, newPassword }` (`newPassword` : 12 à 1 024 caractères, différent de l'actuel) → 200 `{ user }` avec `mustChangePassword: false` et un **nouveau** cookie de session ; toutes les autres sessions du compte sont fermées (401 à leur requête suivante). Mot de passe actuel incorrect → 400 (`fields.currentPassword`), compté comme un échec de connexion : au 5ᵉ, compte verrouillé 15 min et session fermée → 401 |

| POST | `/api/auth/mfa/setup` | bibliothécaire | Ajouté le 2026-12-21. Corps vide. Début d'activation de la double authentification → 200 `{ secret, otpauthUri }` (`Cache-Control: no-store`) : clé base32 à saisir dans l'application d'authentification (ou adresse `otpauth://` à ouvrir sur le téléphone). Déjà activée → 409 (perte du téléphone : commande serveur `npm run mfa:reset`) |
| POST | `/api/auth/mfa/confirm` | bibliothécaire | Ajouté le 2026-12-21. Corps `{ code }` (6 chiffres) : premier code affiché par l'application → 200 `{ recoveryCodes: [10 codes], user }` (`no-store`) ; les codes de secours, à usage unique, ne sont montrés **qu'une fois**. Code faux → 400 (`fields.code`) ; aucune activation en cours → 409 |

Double authentification (décisions du 2026-12-21, audit OWASP 7.2) : exigée de **tout bibliothécaire** (TOTP, RFC 6238 : codes à 6 chiffres renouvelés toutes les 30 s). Tant qu'elle n'est pas activée, seules `GET /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/password` et `POST /api/auth/mfa/setup|confirm` sont permises au bibliothécaire ; toute autre route `/api` → 403 `MFA_SETUP_REQUIRED`. Les clients ne sont pas concernés.

Session : expiration après 30 min d'inactivité et au plus tard 8 h après la connexion ; un compte désactivé perd sa session à la requête suivante (401) ; une session ouverte avant un changement ou une réinitialisation du mot de passe aussi (401). Toute route `/api` non publique répond 401 sans session, même si elle n'existe pas (refus par défaut).

Mot de passe provisoire (décisions du 2026-12-21, audit OWASP 7.4) : remis par le bibliothécaire (inscription ou réinitialisation au guichet), valable **7 jours**. Tant qu'il n'est pas changé, seules `GET /api/auth/me`, `POST /api/auth/logout` et `POST /api/auth/password` sont permises (plus le catalogue public) ; toute autre route `/api` → 403 `PASSWORD_CHANGE_REQUIRED`. Expiré : connexion refusée (401 `TEMPORARY_PASSWORD_EXPIRED`) et session éventuelle fermée.

## Catalogue

| Méthode | Route | Rôle | Description |
|---|---|---|---|
| GET | `/api/categories` | public | Liste triée par nom : `{ "items": [{ "id": 1, "name": "Roman" }] }` |
| GET | `/api/books?q=&category=&page=&pageSize=` | public | Livres non retirés, paginés, triés par titre : `{ isbn, title, category, authors[], available }`. `q` (≤ 100 caractères) cherche dans le titre et le nom des auteurs ; `category` est l'`id` d'une catégorie ; `available` vaut `true` si au moins un exemplaire est disponible. Paramètre inconnu ou invalide → 400 |
| GET | `/api/books?includeRetired=true&…` | bibliothécaire | Même liste, livres retirés compris ; chaque élément ajoute `retired` (booléen) |
| GET | `/api/books/:isbn` | public | Détail : `{ isbn, title, category: { id, name }, authors: [{ id, firstName, lastName }], available, availableCopies, totalCopies, summary }`. `summary` est le résumé du livre (texte brut, retours à la ligne possibles, ≤ 1000 caractères) ou `null` ; absent de la liste. Livre retiré ou ISBN inconnu/mal formé → 404. L'ISBN peut contenir des tirets |
| GET | `/api/books/:isbn?includeRetired=true` | bibliothécaire | Même détail, livre retiré compris, avec `retired` |
| POST | `/api/books` | bibliothécaire | Crée `{ isbn, title, categoryId, authorIds[], summary?, copyCount, publisher }` → 201 + détail (avec `retired`). `copyCount` (ajouté le 2026-12-17) : nombre d'exemplaires créés avec le livre, entier de 1 à 50, numérotés 1 à N ; `publisher` : leur maison d'édition (≤ 100 caractères, obligatoire). Livre et exemplaires sont créés ensemble ou pas du tout. ISBN-10 ou ISBN-13 (978/979) avec clé de contrôle, tirets et espaces acceptés puis retirés. Catégorie ou auteur inconnu → 400 sur le champ ; livre déjà présent, y compris sous son autre écriture (ISBN-10 ↔ ISBN-13 en 978) → 409 |
| PUT | `/api/books/:isbn` | bibliothécaire | Remplace `{ title, categoryId, authorIds[], retired, summary? }` (tous obligatoires sauf `summary` ; ISBN non modifiable) → 200 + détail. `summary` (ajouté le 2026-12-16, facultatif aussi en POST) : texte ≤ 1000 caractères, sans caractère de contrôle hors retour à la ligne et tabulation ; `null` ou chaîne vide = pas de résumé ; absent du PUT = résumé inchangé. `retired: true` retire le livre du catalogue (plus visible ni empruntable, retours toujours possibles) ; `false` le remet en service |
| DELETE | `/api/books/:isbn` | bibliothécaire | Suppression physique → 204, seulement si le livre n'a jamais été emprunté, suggéré ni placé dans une liste de souhaits (ses exemplaires sont supprimés avec lui). Sinon 409 `CONFLICT` et **rien n'est modifié** : le retirer avec PUT `retired: true` (décision du 2026-12-15) |
| GET | `/api/books/:isbn/copies` | bibliothécaire | `{ "items": [{ id, copyNumber, publisher, available, reserved }] }` triés par numéro (livre retiré compris). `reserved` (ajouté le 2026-12-18) : exemplaire réservé pour un client (liste de souhaits actée), donc indisponible ; même format en réponse à POST/PUT d'un exemplaire |
| POST | `/api/books/:isbn/copies` | bibliothécaire | Crée `{ copyNumber, publisher }` → 201 + exemplaire. `copyNumber` entier 1–999999, unique pour le livre (sinon 409) ; livre retiré → 409 |
| PUT | `/api/copies/:id` | bibliothécaire | Remplace `{ copyNumber, publisher }` → 200 + exemplaire |
| DELETE | `/api/copies/:id` | bibliothécaire | 204 si l'exemplaire n'a jamais été emprunté ni réservé, sinon 409 (historique conservé) |
| POST | `/api/categories` | bibliothécaire | Crée `{ name }` (1–50 caractères) → 201 `{ id, name }` ; nom déjà pris, casse ignorée → 409 |
| PUT | `/api/categories/:id` | bibliothécaire | Renomme `{ name }` → 200 `{ id, name }` ; mêmes règles. Pas de suppression de catégorie |
| GET | `/api/authors?q=&page=&pageSize=` | public | `{ "items": [{ id, firstName, lastName }], page, pageSize, total }`, triés par nom puis prénom ; `q` cherche dans « prénom nom », sans tenir compte des accents ni de la casse |
| GET | `/api/authors/:id` | public | Fiche d'un auteur (ajoutée le 2026-12-16) : `{ id, firstName, lastName, writingStyle, books: [{ isbn, title, category, available }] }`. `writingStyle` : description de son style d'écriture (texte brut, ≤ 500 caractères) ou `null`. `books` : ses livres non retirés, triés par titre (liste vide possible) ; `available` vaut `true` si au moins un exemplaire est disponible. Identifiant inconnu ou mal formé → 404 ; paramètre de requête → 400 |
| POST | `/api/authors` | bibliothécaire | Crée `{ lastName, firstName?, writingStyle? }` (`lastName` 1–100 caractères ; `firstName` facultatif, chaîne vide par défaut) → 201 `{ id, firstName, lastName, writingStyle }` |
| PUT | `/api/authors/:id` | bibliothécaire | Remplace `{ lastName, firstName?, writingStyle? }` → 200 `{ id, firstName, lastName, writingStyle }`. `writingStyle` (facultatif) : texte ≤ 500 caractères, sans caractère de contrôle hors retour à la ligne et tabulation ; `null` ou chaîne vide = pas de description ; absent du PUT = description inchangée |
| DELETE | `/api/authors/:id` | bibliothécaire | 204 si l'auteur n'est lié à aucun livre, sinon 409 |

Règles communes à la gestion : corps stricts (tout champ non prévu → 400 `Paramètre inconnu.`), erreurs par champ dans `fields` (y compris `authorIds.0` pour un élément de liste) ; identifiant d'URL mal formé → 404.

## Clients (bibliothécaire)

| Méthode | Route | Description |
|---|---|---|
| GET | `/api/clients?q=&page=&pageSize=` | Liste paginée `{ id, lastName, firstName, email, city }` (sans numéro national), triée par nom. `q` cherche dans le nom, le prénom et l'e-mail ; si `q` est un numéro national complet et valide, recherche **exacte** par empreinte (un fragment de numéro ne trouve rien) |
| GET | `/api/clients/:id` | Détail `{ id, lastName, firstName, street, number, postalCode, city, email, maskedNationalNumber, createdAt }` ; `maskedNationalNumber` = `"••••••••-123"` (3 derniers chiffres). Identifiant inconnu ou mal formé → 404 |
| POST | `/api/clients` | Crée la fiche et le compte client `{ nationalNumber, lastName, firstName, street, number, postalCode, city, email }` → 201 `{ client: <détail>, temporaryPassword, temporaryPasswordExpiresAt }` (en-tête `Cache-Control: no-store`). Le mot de passe provisoire (24 caractères aléatoires) n'est renvoyé **qu'une fois**, jamais stocké en clair ni journalisé (décision du 2026-12-15) ; il expire à `temporaryPasswordExpiresAt` (7 jours) et doit être changé à la première connexion. E-mail déjà utilisé par un compte (casse ignorée) ou numéro national déjà inscrit → 409 avec `fields` |
| POST | `/api/clients/:id/password-reset` | Ajouté le 2026-12-21. Corps vide. Réinitialisation au guichet (client qui a oublié son mot de passe) → 200 `{ temporaryPassword, temporaryPasswordExpiresAt }` (`Cache-Control: no-store`, montré une seule fois) ; l'ancien mot de passe ne fonctionne plus, les sessions ouvertes du client sont fermées, un verrouillage éventuel est levé. Client inconnu ou identifiant mal formé → 404 |
| PUT | `/api/clients/:id` | Remplace les mêmes champs ; `nationalNumber` facultatif (absent : numéro conservé). L'e-mail de connexion du compte suit l'e-mail de la fiche → 200 + détail |

Validation : numéro national belge de 11 chiffres (séparateurs acceptés) avec clé de contrôle modulo 97 ; code postal à 4 chiffres (1000–9999) ; numéro de maison commençant par un chiffre ; e-mail ≤ 254 caractères, enregistré en minuscules.

## Fiche du client connecté

| Méthode | Route | Rôle | Description |
|---|---|---|---|
| GET | `/api/me` | client | Sa propre fiche, même format que `GET /api/clients/:id` (numéro masqué). Identité tirée de la session uniquement |

## Emprunts

| Méthode | Route | Rôle | Description |
|---|---|---|---|
| GET | `/api/loans?status=open\|closed&clientId=&page=&pageSize=` | bibliothécaire | Lignes d'emprunt (un exemplaire d'un emprunt), les plus récentes d'abord : `{ loanId, number, client: { id, lastName, firstName }, isbn, title, copyId, copyNumber, loanDate, returnDate }` (`returnDate` = `null` si en cours) |
| POST | `/api/loans` | bibliothécaire | `{ isbn, clientId, loanDate, copyId? }` → 201 + ligne. Sans `copyId`, l'exemplaire réservé pour ce client est pris en priorité, sinon le premier exemplaire disponible (plus petit numéro) ; un exemplaire réservé pour un **autre** client n'est jamais prêté (409, y compris avec `copyId`). Prêter son exemplaire réservé au client clôt la réservation. Aucun exemplaire disponible, exemplaire déjà sorti ou livre retiré → 409. Prêt antidaté (ajouté le 2026-12-23) : la période d'emprunt ne peut pas englober ni recouvrir un prêt déjà rendu du même exemplaire ; `loanDate` antérieure au dernier retour de l'exemplaire désigné → 409 (le jour même du retour est permis) ; sans `copyId`, ces exemplaires sont écartés. Client ou livre inconnu, exemplaire d'un autre livre, date future ou invalide → 400 sur le champ |
| PATCH | `/api/loans/:id/copies/:copyId/return` | bibliothécaire | `{ returnDate }` → 200 + ligne ; met à jour `Concerne.Date_Retour` de cette ligne seulement. Date future ou antérieure à l'emprunt → 400 ; déjà rendu → 409 ; ligne inconnue → 404 |
| GET | `/api/me/loans?status=&page=&pageSize=` | client | Ses propres emprunts `{ id, isbn, copyNumber, title, category, loanDate, returnDate }`. Identité tirée de la session : tout autre paramètre (ex. `clientId`) → 400 |

Modèle (décision du 2026-12-15) : un emprunt est créé pour un livre à la fois ; les retours se font par ligne, car un emprunt peut regrouper plusieurs exemplaires (données existantes). Dates au format `AAAA-MM-JJ` ; « aujourd'hui » est la date du serveur de base de données. Deux prêts simultanés du même exemplaire : un seul réussit, l'autre reçoit 409.

## Recommandations (client)

Réservées au rôle `client` (visiteur → 401, bibliothécaire → 403). Le client est identifié par sa session : tout paramètre de requête ou champ de corps (dont `clientId`) → 400 `VALIDATION_ERROR`.

| Méthode | Route | Description |
|---|---|---|
| GET | `/api/me/recommendations/quota` | `{ "used": 1, "remaining": 2, "limit": 3, "nextAvailableAt": null }` |
| POST | `/api/me/recommendations` | Corps vide. 201 → suggestion ; 422 `NO_LOAN_HISTORY` ; 429 `QUOTA_EXCEEDED` ; 503 `AI_UNAVAILABLE` |
| GET | `/api/me/recommendations?page=&pageSize=` | Historique de ses suggestions ; chaque entrée contient ses livres liés par `Associer` |

Quota : 3 demandes sur 24 heures **glissantes**. `nextAvailableAt` vaut `null` tant que `remaining > 0` ; sinon, c'est l'heure (ISO 8601, UTC) à laquelle la plus ancienne demande de la fenêtre sort du décompte.

Décompte (décisions du 2026-12-16) :

- 422 `NO_LOAN_HISTORY` : client sans aucun emprunt ; rien n'est décompté.
- 503 `AI_UNAVAILABLE` après un appel à l'IA en échec (panne, délai, réponse illisible) ou dont **aucun** livre proposé n'est un candidat valide du catalogue : la demande **est décomptée** et apparaît dans l'historique avec `books: []`.
- 503 `AI_UNAVAILABLE` sans appel à l'IA (service non configuré, limite globale atteinte, aucun livre candidat) : rien n'est décompté.

Réponse 201 :

```json
{
  "suggestion": {
    "id": 42,
    "createdAt": "2026-12-14T14:03:00Z",
    "attempt": 2,
    "remaining": 1,
    "books": [
      { "isbn": "9782070000000", "title": "…", "category": "Policier", "authors": ["…"], "available": true, "reason": "Courte justification" }
    ]
  }
}
```

- `attempt` : rang de la demande dans la fenêtre de 24 h (1 à 3) ; `remaining` : demandes encore possibles.
- `books` : 1 à 10 livres, dans l'ordre proposé ; uniquement des livres du catalogue, non retirés, jamais empruntés par le client. `available` : au moins un exemplaire est disponible maintenant.
- `reason` : texte brut d'au plus 200 caractères, à afficher comme du texte (jamais interprété comme du HTML).

La justification `reason` n'est renvoyée que dans la réponse 201 : la relation `Associer (#ISBN, #id_suggestion)` du MLD ne la stocke pas, l'historique (`GET /api/me/recommendations`) renvoie donc les livres sans `reason`.

Historique (du plus récent au plus ancien ; `page` ≥ 1, `pageSize` 1 à 100, défaut 20) :

```json
{
  "items": [
    {
      "id": 42,
      "createdAt": "2026-12-14T14:03:00Z",
      "attempt": 2,
      "books": [
        { "isbn": "9782070000000", "title": "…", "category": "Policier", "authors": ["…"], "available": false }
      ]
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 5
}
```

Dans l'historique, `available` reflète l'état **actuel** du livre (un livre retiré depuis est indiqué indisponible).

Réponse 429 :

```json
{ "error": { "code": "QUOTA_EXCEEDED", "message": "Vous avez atteint la limite de 3 demandes sur 24 heures. Merci de patienter.", "nextAvailableAt": "2026-12-12T09:15:00Z" } }
```

## Listes de souhaits (ajoutées le 2026-12-18)

Un client compose une liste de livres du catalogue **disponibles**, puis la valide : elle est alors enregistrée avec la date et l'heure du serveur. Chaque validation crée une nouvelle liste ; les précédentes sont conservées. La liste en cours de composition n'existe que dans la page : rien n'est envoyé ni stocké avant la validation.

Le bibliothécaire **acte** ensuite les listes, dans leur **ordre d'arrivée** (premier arrivé, premier servi). Acter traite la liste entière : pour chaque livre, dans l'ordre de préférence du client, le premier exemplaire libre (plus petit numéro) est **réservé** pour ce client pendant **7 jours** ; s'il n'en reste aucun, le livre est **non honoré**. Un exemplaire réservé n'est plus disponible pour personne d'autre (catalogue, nouvelle liste, prêt) : une liste suivante qui demande un livre dont le dernier exemplaire vient d'être réservé ne l'obtient pas.

| Méthode | Route | Rôle | Description |
|---|---|---|---|
| POST | `/api/me/wishlists` | client | Corps `{ isbns: [...] }` → 201 `{ wishlist }` |
| GET | `/api/me/wishlists?page=&pageSize=` | client | Ses propres listes, de la plus récente à la plus ancienne, avec leur résultat une fois actées |
| GET | `/api/wishlists?status=all\|pending\|processed&order=newest\|oldest&page=&pageSize=` | bibliothécaire | Les listes de tous les clients, triées par date et heure d'enregistrement (`newest` par défaut). `status` (défaut `all`) : `pending` = en attente, `processed` = actées. La file à traiter s'obtient avec `status=pending&order=oldest` |
| POST | `/api/wishlists/:id/process` | bibliothécaire | Corps vide. Acte la liste → 200 `{ wishlist }` (avec le résultat). 409 si la liste est déjà actée, ou si une liste plus ancienne attend encore ; identifiant inconnu ou mal formé → 404 |
| GET | `/api/reservations?page=&pageSize=` | bibliothécaire | Réservations **en cours**, l'échéance la plus proche d'abord : `{ id, reservedAt, expiresAt, isbn, title, copyNumber, client: { id, lastName, firstName } }` |
| POST | `/api/reservations/:id/cancel` | bibliothécaire | Corps vide. Annule une réservation en cours → 204 (l'exemplaire redevient disponible). Réservation terminée (empruntée, annulée, expirée) → 409 ; inconnue ou mal formée → 404 |
| POST | `/api/reservations/:id/borrow` | bibliothécaire | Corps vide (ajouté le 2026-12-18). Remise au client : la réservation en cours devient un **emprunt officiel** de l'exemplaire réservé, pour le client titulaire, daté du jour (date du serveur) ; la réservation se termine (`borrowed`) → 201 + ligne d'emprunt (même format que `POST /api/loans`). Réservation terminée (empruntée, annulée, expirée) ou livre retiré depuis → 409, rien n'est enregistré ; inconnue ou mal formée → 404. Deux demandes simultanées : un seul emprunt |

Règles :

- Le client est identifié par sa session : tout autre champ de corps ou paramètre de requête (dont `clientId`) → 400 `VALIDATION_ERROR`. Visiteur → 401 ; mauvais rôle → 403. Le compte qui acte une liste est celui de la session.
- `isbns` : 1 à 10 ISBN distincts, dans l'ordre de préférence du client (tirets et espaces acceptés puis retirés). Liste vide, trop longue, doublon ou ISBN mal formé → 400 (`fields.isbns` ou `fields["isbns.N"]`).
- Chaque livre doit être **disponible au moment de la validation** : présent au catalogue, non retiré, au moins un exemplaire sans prêt en cours **ni réservation en cours**. Sinon → 400 avec `fields["isbns.N"] = "Ce livre n'est plus disponible."` pour chaque livre en cause, et **rien n'est enregistré**.
- Au plus 5 listes par client sur 24 heures **glissantes** ; au-delà → 429 `QUOTA_EXCEEDED` avec `nextAvailableAt` (même forme que pour les recommandations).
- Ordre d'arrivée imposé par le serveur ; deux bibliothécaires qui actent en même temps passent l'un après l'autre (une même liste n'est jamais actée deux fois).
- Une réservation se termine : par le prêt de l'exemplaire au client (`borrowed`, via `POST /api/reservations/:id/borrow` ou `POST /api/loans`), par annulation (`cancelled`) ou 7 jours après avoir été faite (`expired`, sans action de quiconque).
- Conservation : les listes de plus de 12 mois sont supprimées par la purge (ADR-006), avec leurs réservations.

Une liste (réponse 201, éléments des listes, réponse de `process`) :

```json
{
  "id": "5b0c…-uuid",
  "createdAt": "2026-12-18T14:03:00Z",
  "processedAt": "2026-12-18T16:20:00Z",
  "books": [
    {
      "isbn": "9782070000000", "title": "…", "category": "Policier", "authors": ["…"], "available": false,
      "outcome": "reserved",
      "reservation": { "id": "…", "copyNumber": 2, "expiresAt": "2026-12-25T16:20:00Z", "status": "active" }
    },
    { "isbn": "9782070000017", "title": "…", "category": "Roman", "authors": [], "available": false, "outcome": "not_honored", "reservation": null }
  ]
}
```

- `processedAt` : `null` tant que la liste est en attente.
- `books` garde l'ordre du client ; `available` reflète l'état **actuel** du livre.
- `outcome` : `null` (en attente), `reserved` ou `not_honored`. `reservation` : `null` sauf pour un livre réservé ; `status` vaut `active`, `borrowed`, `cancelled` ou `expired`.
- Pour le bibliothécaire, chaque liste ajoute `client: { id, lastName, firstName }` (jamais le numéro national) et `isNext` (`true` pour la seule liste à acter maintenant : la plus ancienne en attente). La réponse de `GET /api/wishlists` rappelle `status` et `order`, avec `page`, `pageSize` et `total`.

## Remontée d'erreurs du frontend

| Méthode | Route | Rôle | Description |
|---|---|---|---|
| POST | `/api/client-errors` | tous (session facultative) | `{ message (≤ 500), page (chemin sans paramètres), timestamp }` → 204. Débit limité. Aucune donnée personnelle. |

Précisions (jalon 7, 2026-12-16) :

- `message` : texte de 1 à 500 caractères ; `page` : chemin commençant par `/`, sans `?` ni `#` (200 caractères au plus) ; `timestamp` : date-heure ISO 8601 avec fuseau. Tout autre champ → 400 `VALIDATION_ERROR`.
- En-tête `Origin` du frontend obligatoire, comme pour toute requête modifiante (sinon 403).
- 10 rapports par minute et par adresse IP au plus (429 `RATE_LIMITED`).
- Le frontend retire e-mails, numéros et identifiants du message avant l'envoi ; le serveur les retire de nouveau avant d'écrire dans son journal.
