# État du projet — Frontend

Dernière mise à jour : 2026-12-16 (jalon 6)

## En cours

- [ ] Jalon 3 — authentification : contrôlé contre le backend réel ; relecture humaine attendue.
- [ ] Jalon 4 — détail public d'un livre (`/catalogue/:isbn`), gestion des livres, exemplaires, auteurs et catégories (`/gestion/...`) : tests d'interface réussis, contrat contrôlé contre le backend réel (PostgreSQL 19) ; rendu navigateur non contrôlé ; relecture humaine attendue.
- [ ] Jalon 5 — clients (`/gestion/clients`), emprunts et retours (`/gestion/emprunts`), « Mes emprunts » (`/mon-espace`) : tests d'interface réussis, parcours API réel via le proxy Vite réussi ; rendu navigateur non contrôlé ; relecture humaine attendue.
- [ ] Jalon 6 — « Mes recommandations » (`/mon-espace/recommandations`, T8) : tests d'interface réussis, contrat contrôlé contre le backend réel (sans clé OpenAI) ; rendu navigateur non contrôlé ; relecture humaine attendue.
- [ ] Validation par l'humain des ADR-001 à ADR-003 et du contrat d'API (catalogue public validé le 2026-12-15)

## À faire

- [ ] T2 (suite) — Règle ESLint contre `dangerouslySetInnerHTML` (ESLint pas encore installé)
- [ ] T4 (suite) — `errorReporter` et envoi à `/api/client-errors` (jalon 7)
- [ ] T12 — Revue accessibilité, `npm audit`, vérification de la CSP sur le build

## Terminé

- [x] Starter documentaire frontend (PROJECT, règles, ADR, contrat d'API)
- [x] T1 — Dépendances validées et installées : `react`, `react-dom`, `react-router-dom` ; `vite`, `@vitejs/plugin-react`, `vitest`, `jsdom`, `@testing-library/react` (+ `@testing-library/dom`, requis), `@testing-library/user-event` (dev ; Testing Library validée le 2026-12-15).
- [x] T2 (socle) — Proxy `/api`, `.env` racine, seules les variables `VITE_*` exposées, en-têtes de sécurité du serveur de développement, pas de cartes de source en production
- [x] T3 — `src/api/httpClient.js` : cookies, format d'erreur du contrat, délai maximal, crochet 401, réponses invalides, chemin d'API relatif obligatoire
- [x] Conventions de navigation : chemins centralisés dans `src/paths.js`, gabarit `Layout` (lien actif annoncé), page 404
- [x] T4 (partiel) — Error Boundary (`src/components/ErrorBoundary.jsx`) autour du contenu de chaque page : message neutre « Une erreur est survenue, veuillez réessayer. », en-tête toujours utilisable, remise à zéro au changement de page (jalon 3)
- [x] T5 — `/connexion` (libellés, `autocomplete`, bouton désactivé pendant l'envoi, messages 401/429, mot de passe vidé après échec) ; `AuthProvider` (session restaurée par `GET /api/auth/me`, tout 401 → visiteur, état en mémoire uniquement) ; déconnexion dans l'en-tête (échec signalé, état conservé) ; `RequireRole` pour `/mon-espace` (client) et `/gestion` (bibliothécaire) ; retour à la page demandée limité aux chemins internes (anti-redirection ouverte) (jalon 3)
- [x] T6 (partiel) — Page `/catalogue` publique : recherche titre/auteur, filtre par catégorie, pagination, disponibilité en texte, critères dans l'URL, messages de chargement / vide / erreur annoncés

## Jalon 6 — vérifications (2026-12-16)

- `src/pages/MyRecommendationsPage.jsx` (quota, demande unique protégée par un ref + bouton désactivé, livres proposés avec disponibilité et justification, messages 422 / 429 avec heure locale de `nextAvailableAt` / 503, historique paginé, demande sans proposition signalée) ; `src/api/recommendationsApi.js` (délai porté à 65 s pour attendre l'IA) ; `ApiError.details` conserve les champs supplémentaires du contrat ; `formatDateTime` (heure locale).
- `npm test` : 73 tests réussis (10 nouveaux dans `tests/recommendations.test.jsx`), aucun avertissement : double clic → une seule demande, texte HTML de l'IA affiché littéralement (aucun élément créé), quota épuisé → bouton désactivé.
- Compatibilité du contrat contre le backend réel, à travers le proxy Vite : `INTEGRATION_API_ORIGIN=http://localhost:5173 node --env-file=../../.env node_modules/vitest/vitest.mjs run tests/integration` → **9 tests réussis** (dont 3 nouveaux : quota, historique, 503 sans décompte quand aucune clé OpenAI n'est configurée).
- `npm run build` réussi (même avertissement de taille de fichier qu'au jalon 5) ; `npm audit` : 0 vulnérabilité.
- **Non vérifié** : rendu dans un navigateur ; réponse réelle d'OpenAI (aucune clé, validation RGPD en attente).

## Jalons 4 et 5 — vérifications (2026-12-15)

- `npm test` : 63 tests réussis (dont 11 du jalon 4 et 9 du jalon 5, Testing Library), aucun avertissement : erreurs de l'API affichées sous chaque champ (`aria-invalid` + `aria-describedby`), 409 affichés tels quels, suppression confirmée en deux temps, mot de passe provisoire affiché une seule fois et rien dans le stockage du navigateur, numéro national jamais prérempli ni renvoyé s'il n'est pas modifié, « Mes emprunts » sans identifiant de client, date du jour locale (pas UTC).
- `npm run build` réussi ; `npm audit` : 0 vulnérabilité.
- Contrôle sur le backend réel (PostgreSQL 19, base du `.env` racine, seed `--reset`) le 2026-12-15 : `INTEGRATION_API_ORIGIN=http://localhost:5173 npx vitest run` → **69 tests réussis** (dont les 6 de compatibilité du contrat `tests/integration/`, à travers le proxy Vite).
- Parcours réel du jalon 5 via le proxy Vite (inscription, prêt, connexion du client, « Mes emprunts », retour) : réussi ; détail dans `STATUS.md` du backend.
- `npm run build` : réussi, avec un avertissement de taille (un fichier JavaScript > 500 ko après minification) ; à traiter en T12 (découpage par `import()` dynamique).
- **Non vérifié** : rendu et saisie des écrans des jalons 4 et 5 dans un navigateur (les parcours sont couverts par Testing Library et par l'API réelle).

## Vérifications du jalon 3 (2026-12-15)

- `npm test` : 43 tests réussis, dont 19 nouveaux (`tests/auth.test.jsx`, Testing Library) : connexion et redirection par rôle, retour à la page demandée, restauration de session, accès refusé au mauvais rôle, utilisateur déjà connecté, messages 401/429, double soumission impossible, déconnexion réussie et en échec, redirections externes refusées (`//…`, `https://…`, `/\…`), Error Boundary sans détail technique, aucune écriture dans `localStorage`/`sessionStorage` ; aucun avertissement dans la console.
- `npm run build` réussi ; ni nom de secret ni `localStorage` dans `dist/`. `npm audit` : 0 vulnérabilité.
- Chaîne réelle (base jetable → seed → API → proxy Vite) : connexion du bibliothécaire, `/me`, déconnexion, rejeu du cookie copié refusé, verrouillage après 5 échecs ; rendu de `/connexion` contrôlé dans Edge sans interface, et `/gestion` sans session redirige vers `/connexion`.
- **Non vérifié** : la connexion saisie dans un vrai navigateur (le contrôle Edge sans interface ne remplit pas de formulaire ; le parcours est couvert par les tests Testing Library et par l'API réelle) ; navigation au clavier et lecteur d'écran (jalon 7).

## Vérifications du jalon 2 (2026-12-15)

- `npm test` : 24 tests réussis (client HTTP, construction des requêtes, écran catalogue avec Testing Library : recherche au clavier, pagination, alerte d'erreur, état de chargement annoncé, affichage littéral d'un titre contenant du HTML) ; aucun avertissement dans la console.
- Contrôle d'intégration `tests/integration/` : 3 tests réussis contre le backend réel rempli par le seed, **à travers le proxy Vite** (catégories, livres disponibles et indisponibles, pagination, filtre). Commande : `INTEGRATION_API_ORIGIN=http://localhost:5173 npx vitest run tests/integration` (ignoré sans cette variable).
- `npm run build` réussi ; aucun nom de secret dans `dist/`.
- `npm audit` : 0 vulnérabilité.
- Rendu réel contrôlé dans Microsoft Edge (mode sans interface) sur la chaîne complète base jetable → seed → API → proxy Vite : liste, disponibilité « Disponible / Indisponible », recherche par auteur, pagination (« Page 2 sur 2 »), lien actif ; police des champs de formulaire corrigée à cette occasion.
- **Non vérifié** à l'époque : l'instance PostgreSQL de développement du projet (contrôlée depuis, voir jalons 4 et 5) ; navigation au clavier et lecteur d'écran (revue d'accessibilité prévue au jalon 7).

## Points d'attention

- `docs/api-contract.md` est partagé avec le backend : toute modification doit être reportée dans les deux projets.
- Codes d'erreur propres au navigateur (`NETWORK_ERROR`, `TIMEOUT`, `INVALID_RESPONSE`) : hors contrat d'API, car jamais renvoyés par le serveur.
- Pas de CSP sur le serveur de développement (incompatible avec le rechargement à chaud) ; la CSP d'ADR-003 relève du serveur de production, à décider.
- La garde `RequireRole` et l'état de session ne servent qu'à l'affichage : l'API refuse elle-même tout accès sans session ou avec le mauvais rôle.
- Les questions ouvertes du backend (décompte d'un essai en échec, durées de conservation) peuvent changer les messages affichés en F4.
