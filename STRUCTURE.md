# La structure du projet, expliquée simplement

## 1. L'idée générale : un restaurant

Pour comprendre le projet, imaginez un **restaurant** :

| Restaurant | Projet | Rôle |
|---|---|---|
| La **salle** (menus, serveurs, tables) | le **frontend** | ce que l'utilisateur voit et touche |
| La **cuisine** (cuisiniers, réserves, recettes) | le **backend** | là où le vrai travail se fait, à l'abri des regards |
| Le **bon de commande** | le **contrat d'API** | la façon convenue dont la salle parle à la cuisine |
| Le **frigo** | la **base PostgreSQL** | là où sont rangées les données |

**Règle d'or : la sécurité se fait en cuisine.** Un client malin peut contourner le serveur et crier sa commande directement à la cuisine. C'est pourquoi le backend revérifie tout : qui a le droit de faire quoi, le quota de 3 recommandations par 24 h, la validité des données.

```
09_projet_final/
├── starter-agentique-frontend/bibliotheque-frontend/   ← la salle
├── starter-agentique-backend/bibliotheque-backend/     ← la cuisine
├── .github/                                            ← le contrôleur automatique
└── fichiers .md à la racine                            ← les rapports d'ensemble
```

---

## 2. Le backend : la cuisine

Le backend est écrit en Node.js avec Express et stocke ses données dans PostgreSQL. On peut suivre le **trajet d'une demande** comme sur une chaîne de montage. Chaque dossier de `src/` est un poste de travail, qui ne fait qu'une seule chose.

```
Demande → middlewares → routes → schemas → services → repositories → base de données
          (vigiles)     (accueil) (contrôle)  (règles)   (magasiniers)    (frigo)
```

| Dossier | Image | Ce qu'il fait concrètement |
|---|---|---|
| `middlewares/` | les **vigiles** à l'entrée | vérifient la connexion (`requireAuth`), imposent HTTPS (`requireHttps`), contrôlent la provenance (`verifyOrigin`), limitent les abus (`rateLimiters`) |
| `routes/` | l'**accueil** | reçoivent chaque adresse : `auth.js` pour la connexion, `catalog.js` pour le catalogue, etc. |
| `schemas/` | le **contrôle des papiers** | refusent les données mal formées (bibliothèque zod), avec des messages en français |
| `services/` | le **chef** | appliquent les règles métier : un exemplaire ne peut pas être prêté deux fois, le quota d'IA… |
| `repositories/` | les **magasiniers** | seuls autorisés à parler à la base, avec des requêtes SQL sûres |
| `security/` | le **coffre-fort** | mots de passe (`password.js`), double authentification (`totp.js`), journal des actions (`auditLog.js`), alertes (`alerts.js`) |
| `integrations/` | le **fournisseur extérieur** | `openaiClient.js`, le seul fichier qui parle à OpenAI |
| `db/migrations/` | les **plans de rénovation** | 9 fichiers numérotés, de `001` à `009`, qui construisent la base étape par étape |
| `domain/` | les **petits outils** | vérifier un ISBN ou un numéro de registre national |

À côté de `src/`, on trouve deux autres dossiers :

- **`scripts/`** contient les **commandes d'entretien** : créer la base (`setupRoles`), la mettre à jour (`migrate`), la remplir de données fictives (`seed`), la sauvegarder et la restaurer (`backup`, `restore`), effacer les données périmées (`purge`), réinitialiser la double authentification d'une personne (`mfaReset`).
- **`tests/`** contient environ 25 fichiers et **312 tests**. Chacun simule une situation, y compris des tentatives d'attaque, et vérifie que le serveur réagit correctement.

---

## 3. Le frontend : la salle

Le frontend est écrit en React, construit avec Vite et tourne dans le navigateur. Il **ne contient aucun secret** et **ne parle jamais directement** ni à OpenAI ni à la base. Il passe toujours par la cuisine.

| Dossier | Image | Ce qu'il contient |
|---|---|---|
| `pages/` | les **salles** du restaurant | chaque écran : connexion, catalogue, mes souhaits, mes recommandations… |
| `pages/librarian/` | l'**arrière-salle** du personnel | les écrans réservés au bibliothécaire : gérer les livres, les clients, les prêts |
| `components/` | le **mobilier** réutilisable | les briques qui servent partout : carte de livre, pagination, champ de formulaire, message d'erreur |
| `api/` | les **serveurs** qui portent les commandes | un fichier par sujet (`catalogApi.js`, `loansApi.js`…), tous passant par `httpClient.js` |
| `auth/` | le **placeur** à l'entrée | sait qui est connecté (`AuthContext`) et oriente chacun vers les pages de son rôle (`RequireRole`) |
| `hooks/` | les **habitudes de service** | des comportements réutilisés : charger des données, prévenir avant de quitter un formulaire non enregistré |
| `styles/` | la **décoration** | `global.css` |

Les points d'entrée sont `main.jsx`, qui allume l'application, et `App.jsx`, qui définit le plan des pages.

Deux dossiers servent aux tests :

- **`tests/`** contrôle chaque écran isolément ;
- **`e2e/`** simule un vrai visiteur qui parcourt le site dans un navigateur.

---

## 4. Les fichiers `.md` : la documentation

Un fichier `.md` (Markdown) est un simple texte mis en forme. Il y en a à trois niveaux.

### a) Dans chacun des deux projets (même organisation des deux côtés)

| Fichier | À quoi il sert |
|---|---|
| `README.md` | la **notice de démarrage** : comment installer et lancer |
| `PROJECT.md` | le **cahier des charges** : ce que l'application doit faire |
| `AGENTS.md` (et `CLAUDE.md`, qui y renvoie) | le **règlement intérieur pour l'assistant IA** : ce qu'il peut faire, ce qui lui est interdit |
| `docs/STATUS.md` | le **carnet de bord** : où en est le travail, mis à jour après chaque tâche |
| `docs/HANDOFF.md` | la **note de passation** entre deux séances de travail |
| `docs/api-contract.md` | le **bon de commande officiel**, **identique dans les deux projets** |
| `docs/rules/` | les **règles de la maison** : `security.md`, `development.md`, `architecture.md` |
| `docs/decisions/ADR-…` | les **décisions importantes et leur justification**. Exemples : « pourquoi PostgreSQL ? », « pourquoi des sessions par cookie ? » |

### b) Uniquement dans le backend

| Fichier | À quoi il sert |
|---|---|
| `docs/data-model.md` | le **plan du frigo** : les tables de la base et leurs liens |
| `docs/threat-model.md` | la **liste des attaques imaginées** (AB1 à AB26) et la parade prévue pour chacune |
| `docs/registre-traitements.md` | le **registre RGPD** : quelles données personnelles, pourquoi, combien de temps, avec quel sous-traitant (OpenAI) |

### c) À la racine (vue d'ensemble)

| Fichier | À quoi il sert |
|---|---|
| `README.md` | la présentation générale |
| `STRUCTURE.md` | ce document : la structure du projet expliquée simplement |
| `PLANNING_IMPLEMENTATION.md` | le **plan de construction**, étape par étape |
| `LIVRAISON.md` | le **guide de mise en service** : checklist de production, alertes, activation de GitHub |
| `AUDIT_OWASP_2026-12-21.md` | le **bulletin de sécurité** : 37 contrôles conformes, 5 partiels, 0 non conforme |

**À retenir :** le code dit *comment* l'application fonctionne. Les `.md` disent *quoi*, *pourquoi* et *où on en est*.

---

## 5. Dependabot et le dossier `.github/` : le contrôleur automatique

Le dossier `.github/` ne sert à rien sur votre ordinateur. Il ne prend vie **qu'une fois le projet envoyé sur GitHub**. Il contient deux fichiers.

### `workflows/ci.yml` : l'inspecteur qui goûte chaque plat

À chaque envoi de code, GitHub lance seul, sur ses propres machines :

- les tests du backend, sur une base jetable ;
- les tests du frontend ;
- un contrôle de la qualité du code (« lint ») ;
- une construction du site ;
- un audit des failles connues.

Si quelque chose casse, vous le savez immédiatement, **avant** que le code n'arrive sur `main`.

### `dependabot.yml` : le livreur qui surveille les ingrédients

Votre projet utilise des bibliothèques écrites par d'autres : ce sont les « dépendances » (Express, React…). Comme des ingrédients, elles peuvent se périmer, par exemple quand on découvre une faille de sécurité.

Une fois par semaine, Dependabot surveille trois choses :

1. les dépendances du **backend** ;
2. les dépendances du **frontend** ;
3. les outils utilisés par l'inspecteur (`github-actions`).

Quand une nouvelle version existe, il **propose** la mise à jour sous forme de demande de modification (une « pull request »). **Il ne change rien tout seul** : c'est vous qui acceptez ou refusez. Pour ne pas vous inonder, il regroupe les petites mises à jour, et il garde au maximum 5 propositions ouvertes à la fois par projet.

**Lien entre les deux :** chaque proposition de Dependabot passe d'abord chez l'inspecteur (`ci.yml`). Vous savez donc si la mise à jour casse quelque chose avant de l'accepter.
