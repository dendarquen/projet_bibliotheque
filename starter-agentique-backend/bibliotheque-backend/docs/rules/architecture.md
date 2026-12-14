# Architecture — Backend

Chaque choix structurant est justifié par un ADR (`docs/decisions/`).

## Stack

- Node.js LTS (≥ 20), JavaScript (modules ES), framework Express : voir ADR-001
- PostgreSQL (≥ 15), accès via le pilote `pg` en requêtes paramétrées : voir ADR-002
- Sessions côté serveur stockées en base, cookie protégé : voir ADR-004
- OpenAI appelé via `fetch` natif de Node, sans SDK : voir ADR-005

### Dépendances proposées (à valider par l'humain avant toute installation)

| Paquet | Usage | Menace couverte |
|---|---|---|
| `express` | Serveur HTTP et routage | — |
| `helmet` | En-têtes de sécurité | A02 |
| `cors` | CORS restreint à l'origine du frontend | A01/A02 |
| `express-rate-limit` | Limitation de débit (connexion, recommandations) | A06/A07 |
| `express-session` + `connect-pg-simple` | Sessions serveur stockées en base | A07 |
| `pg` | Pilote PostgreSQL, requêtes paramétrées | A05 |
| `argon2` | Hachage des mots de passe (Argon2id) | A04/A07 |
| `zod` | Validation des entrées et de la réponse OpenAI | A05/A08 |
| `pino` | Journalisation JSON structurée avec masquage des champs sensibles | A09 |
| `supertest` (dev) | Tests des routes HTTP | — |

Tests avec `node:test` (intégré à Node). Configuration lue via `node --env-file=.env` (pas de `dotenv`).

## Organisation des fichiers

```text
.
├── src/
│   ├── server.js              # démarrage HTTP uniquement
│   ├── app.js                 # assemblage Express : middlewares, routes, gestion d'erreurs
│   ├── config.js              # lecture et validation des variables d'environnement
│   ├── db/
│   │   ├── pool.js            # pool de connexions PostgreSQL
│   │   └── migrations/        # 001_schema_initial.sql, 002_suggestions.sql…
│   ├── middlewares/           # requireAuth, requireRole, validate, errorHandler, rateLimiters
│   ├── routes/                # auth, books, authors, clients, loans, me, recommendations, clientErrors
│   ├── services/              # logique métier (loans, recommendations, quota)
│   ├── repositories/          # accès aux données : seules à contenir du SQL
│   ├── integrations/
│   │   └── openaiClient.js    # seul module qui appelle OpenAI
│   ├── security/              # crypto (chiffrement des champs), password, logger
│   └── schemas/               # schémas de validation zod
├── tests/
├── docs/
├── .env.example
└── package.json
```

## Responsabilités

- `src/routes/` : déclare les routes, applique `requireAuth`/`requireRole`/`validate`, appelle un service. Pas de SQL, pas d'appel OpenAI.
- `src/services/` : règles métier (quota, disponibilité d'un livre, construction de la demande de recommandation). Pas d'objet `req`/`res`.
- `src/repositories/` : requêtes SQL paramétrées. Ne contiennent aucune règle métier.
- `src/integrations/openaiClient.js` : construit l'appel HTTP vers `api.openai.com`, applique timeout et `max_tokens`, valide la réponse. Ne lit pas la base.
- `src/security/` : chiffrement des champs sensibles, hachage des mots de passe, logger avec masquage.
- `src/config.js` : seul endroit qui lit `process.env`.
- `src/middlewares/errorHandler.js` : seul endroit qui transforme une exception en réponse HTTP.

## Règles

- Le sens des dépendances est : routes → services → repositories / integrations. Jamais l'inverse.
- Aucune route n'est ajoutée sans être décrite dans `docs/api-contract.md`.
- Une route est protégée par défaut : l'absence de `requireAuth` doit être justifiée et listée dans le contrat.
- Le quota de recommandations est vérifié dans une transaction SQL (verrou sur la ligne du client).
