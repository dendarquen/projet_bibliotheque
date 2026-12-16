# Architecture — Frontend

Chaque choix structurant est justifié par un ADR (`docs/decisions/`).

## Stack

- React 18+ avec Vite, JavaScript (modules ES), HTML/CSS : voir ADR-001
- Session par cookie géré par le backend, état utilisateur relu via l'API : voir ADR-002
- En-têtes de sécurité, CSP, proxy de développement : voir ADR-003

### Dépendances proposées (à valider par l'humain avant toute installation)

| Paquet | Usage |
|---|---|
| `react`, `react-dom` | Interface |
| `react-router-dom` | Navigation entre écrans |
| `vite`, `@vitejs/plugin-react` (dev) | Serveur de développement et build |
| `vitest`, `@testing-library/react`, `jsdom` (dev) | Tests |
| `eslint` + `eslint-plugin-react` (dev) | Analyse statique, interdiction de `dangerouslySetInnerHTML` (ESLint 9 : `eslint-plugin-react` ne prend pas encore en charge ESLint 10) |
| `axe-core` (dev) | Tests automatiques d'accessibilité (WCAG 2.1 A/AA), validé le 2026-12-16 |
| `@playwright/test` (dev) | Tests de bout en bout dans Edge (déjà installé, aucun navigateur téléchargé), validé le 2026-12-16 |

Pas de bibliothèque d'état global, de client HTTP (`fetch` natif) ni de framework CSS : à justifier par un ADR si le besoin apparaît.

## Organisation des fichiers

```text
.
├── index.html
├── public/
├── src/
│   ├── main.jsx               # point d'entrée
│   ├── App.jsx                # routes et Error Boundary global
│   ├── api/
│   │   ├── httpClient.js      # fetch, credentials, format d'erreur, timeout, 401
│   │   ├── authApi.js
│   │   ├── booksApi.js
│   │   ├── loansApi.js
│   │   ├── clientsApi.js
│   │   ├── recommendationsApi.js
│   │   └── errorReporter.js   # remontée à /api/client-errors
│   ├── auth/                  # AuthContext (utilisateur courant depuis /api/auth/me), RequireRole
│   ├── pages/                 # LoginPage, CatalogPage, MyLoansPage, RecommendationsPage, admin/...
│   ├── components/            # composants réutilisables (BookCard, Pagination, ErrorMessage…)
│   ├── utils/                 # formatage de dates, validation de confort
│   └── styles/
├── tests/
├── docs/
├── .env.example
└── vite.config.js             # proxy /api en dev, en-têtes de sécurité
```

## Responsabilités

- `src/api/` : seul endroit qui appelle le réseau. Traduit les réponses en objets ou en erreurs typées (`code` du contrat). Ne manipule pas l'interface.
- `src/auth/` : état de session en mémoire uniquement, relu depuis l'API au chargement.
- `src/pages/` : assemblent composants et appels API pour un écran.
- `src/components/` : affichage ; pas d'appel réseau direct.

## Règles

- Le frontend ne connaît que les routes de `docs/api-contract.md`.
- Les textes venant de l'API ou de l'IA sont rendus via JSX (échappement automatique), jamais en HTML.
- Une garde de route par rôle est un confort ; l'API reste l'arbitre.
