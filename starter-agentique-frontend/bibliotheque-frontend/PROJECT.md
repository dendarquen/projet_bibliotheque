# Bibliothèque — Frontend (interface de gestion des emprunts et recommandations)

## Objectif

Offrir une interface web claire aux clients et aux bibliothécaires d'une bibliothèque : consulter le catalogue, suivre les emprunts, gérer le fonds et les clients, et obtenir des recommandations d'emprunts proposées par une IA à partir des emprunts précédents du client et des catégories des livres empruntés.

Le frontend consomme exclusivement l'API du backend (`docs/api-contract.md`). Il ne détient aucun secret et n'appelle jamais OpenAI directement.

## Utilisateurs

- **Client emprunteur** : se connecter, rechercher des livres, consulter ses emprunts, demander des recommandations (3 essais maximum par 24 h), revoir ses suggestions passées.
- **Bibliothécaire** : se connecter, gérer livres et auteurs, gérer les fiches clients, enregistrer emprunts et retours.

## Fonctionnalités

### F1 — Connexion et déconnexion

Critères d'acceptation :

- [ ] Le formulaire de connexion est compatible avec les gestionnaires de mots de passe (`<form>`, `autocomplete="username"` et `autocomplete="current-password"`, libellés associés).
- [ ] Un échec affiche un message neutre (« Identifiants incorrects ») ; un 429 affiche « Trop de tentatives, réessayez plus tard ».
- [ ] Après connexion, l'utilisateur arrive sur l'accueil de son rôle ; après déconnexion, il revient à l'écran de connexion et le bouton « retour » du navigateur n'affiche plus de données.
- [ ] Aucun jeton ni donnée utilisateur n'est stocké dans `localStorage`, `sessionStorage` ou IndexedDB ; l'état de session est obtenu via `GET /api/auth/me`.
- [ ] Une réponse 401 sur n'importe quel appel ramène à l'écran de connexion.

### F2 — Catalogue

Critères d'acceptation :

- [ ] Recherche par texte (100 caractères max) et filtre par catégorie, résultats paginés.
- [ ] Chaque livre affiche titre, auteurs, catégorie et disponibilité.
- [ ] Les textes provenant de l'API sont affichés comme du texte (un titre contenant `<script>` s'affiche littéralement).
- [ ] Aucun résultat → message « Aucun livre ne correspond à votre recherche ».

### F3 — Mes emprunts (client)

Critères d'acceptation :

- [ ] Liste paginée des emprunts du client connecté : titre, catégorie, date d'emprunt, date de retour ou « en cours ».
- [ ] L'URL ne contient aucun identifiant de client.

### F4 — Mes recommandations (client)

Critères d'acceptation :

- [ ] La page affiche le nombre d'essais restants sur 24 h (`GET /api/me/recommendations/quota`).
- [ ] Le bouton « Obtenir des recommandations » déclenche `POST /api/me/recommendations`, est désactivé pendant la requête (pas de double envoi) et affiche un indicateur de chargement.
- [ ] Les livres proposés s'affichent avec titre, auteurs, catégorie et la justification courte, en texte.
- [ ] Sur 429 `QUOTA_EXCEEDED`, la page affiche : « Vous avez atteint la limite de 3 demandes sur 24 heures. Vous pourrez de nouveau demander des recommandations le [date et heure locales]. »
- [ ] Sur 422 `NO_LOAN_HISTORY`, un message explique qu'il faut au moins un emprunt.
- [ ] Sur 503, un message neutre invite à réessayer plus tard.
- [ ] L'historique des suggestions précédentes est consultable.
- [ ] Une mention informe le client que les recommandations sont générées par une IA à partir de ses emprunts, sans transmission de son identité.

### F5 — Gestion du catalogue (bibliothécaire)

Critères d'acceptation :

- [ ] Formulaires de création/modification de livres (ISBN, titre, date d'achat, catégorie, auteurs) et d'auteurs.
- [ ] Les erreurs de validation renvoyées par l'API (`fields`) s'affichent à côté des champs concernés.
- [ ] Les écrans de gestion ne sont proposés qu'au rôle bibliothécaire (confort uniquement : l'API refuse de toute façon).

### F6 — Gestion des clients (bibliothécaire)

Critères d'acceptation :

- [ ] Liste paginée et recherche ; fiche détaillée avec numéro national masqué tel que renvoyé par l'API.
- [ ] Formulaire de création/modification avec validation de confort (format e-mail, code postal) ; le serveur reste l'arbitre.
- [ ] Les URL utilisent l'identifiant opaque renvoyé par l'API, jamais le numéro national.

### F7 — Emprunts et retours (bibliothécaire)

Critères d'acceptation :

- [ ] Enregistrer un emprunt (choix du client et d'un livre ayant au moins un exemplaire disponible ; le backend attribue l'exemplaire) et un retour.
- [ ] Un 409 (aucun exemplaire disponible) affiche un message clair.

### F8 — Erreurs et robustesse

Critères d'acceptation :

- [ ] Toute erreur inattendue affiche un message neutre (« Une erreur est survenue, veuillez réessayer. ») sans détail technique ; l'application ne plante pas (Error Boundary).
- [ ] Une réponse non conforme (non-JSON, champ manquant) est gérée sans plantage.
- [ ] Les erreurs JavaScript sont remontées à `POST /api/client-errors` sans donnée personnelle (pas de contenu de formulaire, chemin sans paramètres).
- [ ] La console du navigateur n'affiche aucune donnée personnelle.

## Hors périmètre

- Appel direct à OpenAI ou à la base de données.
- Application mobile native, mode hors ligne.
- Inscription en libre-service des clients.
- Paiements, réservations, amendes.

## Contraintes

- React + Vite, JavaScript (ADR-001).
- Session par cookie `HttpOnly` géré par le backend ; aucun stockage de données sensibles dans le navigateur (ADR-002).
- En-têtes de sécurité et CSP, HTTPS en production (ADR-003).
- Sécurité : OWASP Top 10 (2025), voir `docs/rules/security.md`. RGPD : afficher le minimum de données personnelles nécessaire.
- Nombre de dépendances limité, fichier de verrouillage commité, audits réguliers.
