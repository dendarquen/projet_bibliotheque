# Planning d'implémentation — projet bibliothèque

## Objectif et état de départ

Ce planning coordonne les projets `bibliotheque-backend` (API Express, PostgreSQL,
recommandations IA) et `bibliotheque-frontend` (React/Vite). L'état actuel est
documentaire : les exigences, le MLD, les contrats d'API et les décisions sont décrits,
mais les deux états de projet indiquent que les applications restent à initialiser.

L'implémentation est menée par jalons intégrés : chaque jalon comprend un travail
backend, son travail frontend correspondant et une validation commune. Aucun écran
fonctionnel ne doit dépendre d'une API qui n'est pas définie dans le contrat partagé.

## Décisions préalables

Avant le premier jalon, faire valider par le responsable du projet :

- le MLD complété de `docs/data-model.md`, notamment les clés techniques, les dates et
  les liens `Suggestions`–`Associer`–`Livre` ;
- les ADR-001 à ADR-006 et le contrat d'API commun ;
- les questions ouvertes RGPD/authentification (numéro national, conservation,
  traitement OpenAI, MFA) et le choix de l'hébergement PostgreSQL.

Le contrat partagé doit également être harmonisé avec les exigences : par exemple, les
champs de formulaire du frontend doivent correspondre au schéma et aux routes de l'API.

## Configuration et secrets communs

Le fichier de configuration local unique est
`09_projet_final/.env` à la racine du projet, en dehors des sous-dossiers frontend et
backend. Il est ignoré par Git. Fournir un `.env.example` racine sans valeur réelle et
y documenter les variables communes et backend, notamment `DATABASE_URL`,
`SESSION_SECRET`, `DATA_ENCRYPTION_KEY`, `OPENAI_API_KEY`, `OPENAI_MODEL`,
`OPENAI_TIMEOUT_MS`, `NODE_ENV`, `PORT` et `FRONTEND_ORIGIN`.

Le backend charge explicitement ce fichier racine et valide les variables au démarrage.
Il est le seul à lire les secrets. Le frontend ne charge jamais la clé OpenAI, le mot de
passe PostgreSQL, la clé de chiffrement ni le secret de session. Son URL API reste
publique et relative (`/api`) ; le proxy Vite et l'origine de production sont configurés
sans exposer de secret.

Les secrets durables ou de configuration sont dans le `.env` commun. Les identifiants
de session créés pour chaque connexion sont différents : ils sont conservés côté
serveur dans la table de sessions et transmis au navigateur uniquement par cookie
`HttpOnly`; ils ne sont pas écrits dans le `.env`, les journaux ou le stockage web.

## Jalons synchronisés

### Jalon 1 — Schéma PostgreSQL et socles applicatifs

**Premier jalon d'implémentation : la base de données.**

- **Backend :** initialiser Node/Express et les migrations SQL numérotées ; mettre en
  place PostgreSQL, le pool `pg`, les rôles à privilèges minimaux, le schéma validé
  (`Client`, `Livre`, `Auteur`, `Ecrit`, `Exemplaire`, `Emprunt`, `Concerne`,
  `Suggestions`, `Associer`, `Categorie`, `Compte`, sessions), clés étrangères,
  contraintes, index et règles de disponibilité.
- **Frontend :** initialiser React/Vite en parallèle, établir le proxy `/api`, les
  conventions de navigation et le client HTTP minimal contre le contrat partagé ;
  aucun secret n'est ajouté au bundle.
- **Validation commune :** appliquer puis rejouer les migrations sur une base vide ;
  vérifier les relations, contraintes et index, la connexion du backend et le proxy
  frontend. Aucun travail fonctionnel ultérieur ne commence avant ce feu vert.

### Jalon 2 — Génération et vérification des données

- **Backend :** créer un générateur/seed reproductible de données exclusivement
  fictives : catégories, livres, auteurs, exemplaires, clients, comptes, emprunts et
  relations `Suggestions`/`Associer`. Couvrir les cas nécessaires : exemplaire
  disponible et emprunté, historique de prêt, client sans historique, suggestions avec
  plusieurs livres et quota partiellement ou totalement consommé. Ne jamais utiliser
  de données personnelles réelles.
- **Frontend :** ajouter le parcours de vérification connecté au backend (au minimum
  catalogue paginé et indicateurs de disponibilité) et les contrôles d'intégration
  permettant de confirmer que les données générées sont visibles via l'API.
- **Validation commune :** le seed peut être relancé sans doublons ou produire une base
  de test propre sur commande ; vérifier les clés étrangères, les comptes de test et
  la visibilité des données via l'API, sans accès direct du navigateur à PostgreSQL.

### Jalon 3 — API de base et parcours d'authentification

- **Backend :** erreurs uniformes, journalisation masquée, validation des entrées,
  health check, sessions PostgreSQL, Argon2id, connexion/déconnexion, limitation des
  échecs, autorisations par rôle et vérification d'Origin.
- **Frontend :** gestionnaire global des erreurs, client HTTP avec cookies et réponses
  typées, connexion/déconnexion, restauration de session via `/api/auth/me`, routes
  client/bibliothécaire protégées et retours compréhensibles sur 401/429.
- **Validation commune :** parcours complet avec comptes fictifs, vérification des
  rôles, invalidation de session, refus par défaut et absence de jeton dans le stockage
  navigateur ou les journaux.

### Jalon 4 — Catalogue, auteurs, catégories et exemplaires

- **Backend :** lecture paginée/recherche/filtrage ; routes de gestion des livres,
  auteurs, catégories et exemplaires ; validation ISBN ; retrait logique des livres.
- **Frontend :** catalogue de consultation et écrans bibliothécaire pour gérer ces
  entités et leurs exemplaires, avec erreurs de validation et disponibilité.
- **Validation commune :** comparer formulaires, réponses et contrat d'API ; tester
  pagination, filtres, ISBN invalides, rôles, retrait et disponibilité selon les copies.

### Jalon 5 — Clients, emprunts et retours

- **Backend :** gestion sécurisée des clients, chiffrement et pseudonymisation si le
  numéro national est maintenu ; création des emprunts transactionnelle sur un
  exemplaire disponible ; retours dans `Concerne` ; vues limitées aux emprunts du
  client courant.
- **Frontend :** écrans de gestion des clients pour le bibliothécaire, consultation
  personnelle des emprunts, enregistrement de prêts et retours, sélection d'exemplaires
  disponibles.
- **Validation commune :** tester accès horizontal, données masquées, emprunts
  concurrents du même exemplaire, dates invalides, retours et réponses 404/409.

### Jalon 6 — Suggestions générées à partir de la base

- **Backend :** fournir au service de recommandation des dépôts de lecture paramétrés
  qui extraient l'historique et les catégories utiles du client, puis les livres
  candidats non empruntés. L'IA n'accède pas directement à PostgreSQL et ne reçoit
  aucune identité : le backend lui transmet seulement le contexte nécessaire. Valider
  les ISBN retournés contre le catalogue, enregistrer la demande dans `Suggestions`,
  puis les livres recommandés dans `Associer`. Implémenter quota transactionnel de
  trois demandes glissantes par 24 h, historique et traitement des erreurs OpenAI.
- **Frontend :** afficher quota et disponibilité, lancer une demande sans double envoi,
  présenter les livres proposés et les états sans historique, quota atteint ou IA
  indisponible, puis consulter l'historique.
- **Validation commune :** tester avec OpenAI simulé ; vérifier qu'une suggestion et ses
  ISBN liés sont persistés, que les ISBN inexistants sont écartés, que les données
  personnelles ne sortent pas du backend et que les requêtes simultanées ne dépassent
  pas le quota. Un essai réel OpenAI n'est autorisé qu'après validation RGPD, avec
  données fictives et secret dans le `.env` racine.

### Jalon 7 — Robustesse, accessibilité et sécurité

- **Backend :** terminer les cas d'abus AB1–AB18, limites de débit, validation, erreurs
  neutres, purge selon les décisions de conservation, audits de dépendances et
  configuration de production.
- **Frontend :** accessibilité clavier/lecteur d'écran, échappement de tout texte API/IA,
  Error Boundary, CSP et en-têtes, gestion des erreurs réseau et rapport sans données
  personnelles.
- **Validation commune :** tests unitaires, API, intégration et bout-en-bout ; npm
  audit/SBOM, revue des journaux, CSP, cookies et absence de secrets dans les builds.

### Jalon 8 — Livraison intégrée

- **Backend :** procédure reproductible de migration, seed de développement, démarrage,
  sauvegarde/restauration et déploiement.
- **Frontend :** build de production et configuration de l'origine API sur le même site
  ou derrière un proxy compatible avec le cookie `SameSite=Strict`.
- **Validation commune :** installer depuis un environnement propre, configurer le
  `.env` local hors Git, migrer la base, générer les données fictives, démarrer les deux
  applications et exécuter les parcours d'acceptation client/bibliothécaire.

## Règles de synchronisation

1. Chaque jalon est estimé, implémenté et accepté comme une paire backend/frontend ;
   les deux côtés utilisent la même version du contrat d'API.
2. Toute évolution du contrat se fait simultanément dans les deux copies et inclut un
   test de compatibilité.
3. Les données sont générées après la création et validation du schéma, jamais avant.
4. Les secrets ne sont ni commités ni copiés dans les dossiers frontend/backend ;
   `.env.example` contient uniquement des noms et explications, jamais de valeurs.
5. Un jalon ne passe au suivant qu'après ses validations communes et la mise à jour des
   deux fichiers `docs/STATUS.md`.

## Ordre critique

Validation des choix ouverts → **schéma PostgreSQL** → **seed fictif et vérification
des données** → contrat et parcours intégrés → catalogue → clients/emprunts → suggestions
alimentées par des lectures contrôlées de la base → sécurité et livraison.
