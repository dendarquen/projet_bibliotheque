# État du projet — Frontend

Dernière mise à jour : 2026-12-14

## En cours

- [ ] Validation par l'humain des ADR-001 à ADR-003 et du contrat d'API

## À faire

- [ ] T1 — Valider la liste des dépendances, initialiser Vite + React, fichier de verrouillage (—)
- [ ] T2 — Proxy `/api` de développement, en-têtes de sécurité, règle ESLint contre `dangerouslySetInnerHTML` (—)
- [ ] T3 — `httpClient` : credentials, format d'erreur du contrat, timeout, gestion 401, réponses invalides (F8)
- [ ] T4 — Error Boundary global, message neutre, `errorReporter` (F8)
- [ ] T5 — Page de connexion, contexte d'authentification, déconnexion (F1)
- [ ] T6 — Catalogue : recherche, filtre, pagination (F2)
- [ ] T7 — Mes emprunts (F3)
- [ ] T8 — Mes recommandations : quota, demande, affichage, messages 422/429/503, historique (F4)
- [ ] T9 — Gestion des livres et auteurs (F5)
- [ ] T10 — Gestion des clients (F6)
- [ ] T11 — Emprunts et retours (F7)
- [ ] T12 — Revue accessibilité, `npm audit`, vérification de la CSP sur le build

## Terminé

- [x] Starter documentaire frontend (PROJECT, règles, ADR, contrat d'API)

## Points d'attention

- `docs/api-contract.md` est partagé avec le backend : toute modification doit être reportée dans les deux projets.
- Le cookie `SameSite=Strict` impose un frontend et une API sur le même site : proxy Vite en développement, hébergement à décider pour la production.
- Les questions ouvertes du backend (décompte d'un essai en échec, durées de conservation) peuvent changer les messages affichés en F4.
