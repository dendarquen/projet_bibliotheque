# État du projet — Frontend

Dernière mise à jour : 2026-12-15

## En cours

- [ ] Jalon 2 (PLANNING_IMPLEMENTATION.md) : catalogue de vérification écrit et contrôlé contre le backend réel ; **feu vert humain attendu**.
- [ ] Validation par l'humain des ADR-001 à ADR-003 et du contrat d'API (catalogue public validé le 2026-12-15)

## À faire

- [ ] T2 (suite) — Règle ESLint contre `dangerouslySetInnerHTML` (ESLint pas encore installé)
- [ ] T4 — Error Boundary global, message neutre, `errorReporter` (F8)
- [ ] T5 — Page de connexion, contexte d'authentification (branché sur `setUnauthenticatedHandler`), déconnexion (F1)
- [ ] T6 (suite) — Détail d'un livre (jalon 4)
- [ ] T7 — Mes emprunts (F3)
- [ ] T8 — Mes recommandations : quota, demande, affichage, messages 422/429/503, historique (F4)
- [ ] T9 — Gestion des livres et auteurs (F5)
- [ ] T10 — Gestion des clients (F6)
- [ ] T11 — Emprunts et retours (F7)
- [ ] T12 — Revue accessibilité, `npm audit`, vérification de la CSP sur le build

## Terminé

- [x] Starter documentaire frontend (PROJECT, règles, ADR, contrat d'API)
- [x] T1 — Dépendances validées et installées : `react`, `react-dom`, `react-router-dom` ; `vite`, `@vitejs/plugin-react`, `vitest`, `jsdom` (dev). Testing Library non installée (non validée) : les tests d'écran utilisent `react-dom` et `act`.
- [x] T2 (socle) — Proxy `/api`, `.env` racine, seules les variables `VITE_*` exposées, en-têtes de sécurité du serveur de développement, pas de cartes de source en production
- [x] T3 — `src/api/httpClient.js` : cookies, format d'erreur du contrat, délai maximal, crochet 401, réponses invalides, chemin d'API relatif obligatoire
- [x] Conventions de navigation : chemins centralisés dans `src/paths.js`, gabarit `Layout` (lien actif annoncé), page 404
- [x] T6 (partiel) — Page `/catalogue` publique : recherche titre/auteur, filtre par catégorie, pagination, disponibilité en texte, critères dans l'URL, messages de chargement / vide / erreur annoncés

## Vérifications du jalon 2 (2026-12-15)

- `npm test` : 22 tests réussis (client HTTP, construction des requêtes, écran catalogue en DOM simulé dont l'affichage littéral d'un titre contenant du HTML) ; aucun avertissement dans la console.
- Contrôle d'intégration `tests/integration/` : 3 tests réussis contre le backend réel rempli par le seed, **à travers le proxy Vite** (catégories, livres disponibles et indisponibles, pagination, filtre). Commande : `INTEGRATION_API_ORIGIN=http://localhost:5173 npx vitest run tests/integration` (ignoré sans cette variable).
- `npm run build` réussi ; aucun nom de secret dans `dist/`.
- `npm audit` : 0 vulnérabilité.
- Rendu réel contrôlé dans Microsoft Edge (mode sans interface) sur la chaîne complète base jetable → seed → API → proxy Vite : liste, disponibilité « Disponible / Indisponible », recherche par auteur, pagination (« Page 2 sur 2 »), lien actif ; police des champs de formulaire corrigée à cette occasion.
- **Non vérifié** : l'instance PostgreSQL de développement du projet (`.env` racine encore vide au 2026-12-15) ; navigation au clavier et lecteur d'écran (revue d'accessibilité prévue au jalon 7).

## Points d'attention

- `docs/api-contract.md` est partagé avec le backend : toute modification doit être reportée dans les deux projets.
- Codes d'erreur propres au navigateur (`NETWORK_ERROR`, `TIMEOUT`, `INVALID_RESPONSE`) : hors contrat d'API, car jamais renvoyés par le serveur.
- Pas de CSP sur le serveur de développement (incompatible avec le rechargement à chaud) ; la CSP d'ADR-003 relève du serveur de production, à décider.
- Recherche sensible aux accents (« leonie » ne trouve pas « Léonie ») : l'extension PostgreSQL `unaccent` serait nécessaire, à décider.
- Les questions ouvertes du backend (décompte d'un essai en échec, durées de conservation) peuvent changer les messages affichés en F4.
