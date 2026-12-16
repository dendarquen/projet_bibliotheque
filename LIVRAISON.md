# Livraison — installer et exploiter la bibliothèque

Ce guide décrit l'installation de l'application sur un serveur. Une seule application Node.js (l'API Express) sert à la fois l'API (`/api/...`) et l'interface React déjà construite. Le navigateur ne parle donc qu'à **une seule origine**. Pourquoi ce choix : les cookies de session restent simples (même site), la CSP est posée par l'API, et il y a un seul service à surveiller.

```
Navigateur ──HTTPS──► proxy inverse (certificat TLS) ──HTTP local──► API Express ──► PostgreSQL
                                                         ├─ /api/...  → API
                                                         └─ le reste  → build React (dist)
```

## 1. Prérequis

| Élément | Version | Rôle |
| --- | --- | --- |
| Node.js | 22.9 ou plus (testé avec 26) | exécute l'API et construit l'interface |
| PostgreSQL | 18 ou plus (testé avec 19) | base de données |
| `pg_dump` / `pg_restore` | même version que le serveur PostgreSQL | sauvegardes |
| Proxy inverse (nginx, Caddy, IIS…) | — | HTTPS, certificat |

## 2. Fichier `.env` de production

Partir de `.env.example`, placé à la racine du projet, à côté des deux dossiers `starter-agentique-*`. Le fichier `.env` n'est **jamais** commité ni copié ailleurs. Sur Linux, ses droits doivent être `chmod 600`.

Valeurs propres à la production :

| Variable | Valeur attendue |
| --- | --- |
| `NODE_ENV` | `production`. L'API refuse alors de démarrer sans HTTPS ni journal. |
| `FRONTEND_ORIGIN` | l'adresse publique du site, par exemple `https://bibliotheque.example.test`. Elle doit commencer par `https://`. |
| `FRONTEND_DIST_DIR` | chemin absolu du build, par exemple `/srv/bibliotheque/starter-agentique-frontend/bibliotheque-frontend/dist`. |
| `TRUST_PROXY` | `1` derrière un seul proxy inverse. Sans ce réglage, la limitation des tentatives de connexion voit tout le monde avec la même adresse IP. |
| `LOG_LEVEL` | `info`. `silent` est refusé. |
| `PORT` | port local de l'API, par exemple `3000`. Le proxy seul doit y accéder. |
| `DATABASE_URL` / `DATABASE_MIGRATION_URL` | rôle de l'API / rôle propriétaire, avec des mots de passe longs et aléatoires. |
| `SESSION_SECRET`, `DATA_ENCRYPTION_KEY`, `BACKUP_ENCRYPTION_KEY` | générées une fois (voir `.env.example`). Elles doivent toutes être **différentes**. |
| `SEED_ACCOUNT_PASSWORD`, `TEST_DATABASE_ADMIN_URL` | **vides**. Les données fictives sont interdites en production. |
| `VITE_API_BASE_URL` | `/api`, utilisée au moment du build. |

Conservez une copie de `DATA_ENCRYPTION_KEY` et de `BACKUP_ENCRYPTION_KEY` **hors du serveur**, par exemple dans un gestionnaire de mots de passe. Sans la première, les numéros nationaux chiffrés sont perdus. Sans la seconde, les sauvegardes sont illisibles.

## 3. Première installation

Toutes les commandes se tapent depuis la racine du projet.

```sh
# 1. Dépendances, exactement celles de package-lock.json.
cd starter-agentique-backend/bibliotheque-backend && npm ci --omit=dev && cd ../..
cd starter-agentique-frontend/bibliotheque-frontend && npm ci && npm run build && cd ../..

# 2. Base et rôles. À faire une seule fois : DATABASE_ADMIN_URL est nécessaire
#    ici, puis on la retire du .env.
cd starter-agentique-backend/bibliotheque-backend
npm run db:roles
npm run db:migrate

# 3. Démarrage, à confier à un gestionnaire de service : systemd, pm2, service Windows…
npm start
```

Vérification immédiate : `curl https://bibliotheque.example.test/api/health` doit répondre `{"status":"ok"}`.

> **Limite connue :** aucun outil ne crée encore le **premier compte bibliothécaire** en production. Le générateur de données fictives (`db:seed`) y est interdit, à juste titre. Il faut décider de la méthode, par exemple un script `db:create-librarian` avec un mot de passe saisi au clavier, avant la mise en service réelle.

## 4. Mise à jour

```sh
# 1. Sauvegarde AVANT toute mise à jour (section 5).
npm run db:backup
# 2. Arrêter le service, puis récupérer le nouveau code (git pull ou archive).
# 3. Réinstaller et reconstruire.
npm ci --omit=dev                      # backend
npm ci && npm run build                # frontend
# 4. Appliquer les nouvelles migrations, puis redémarrer.
npm run db:migrate
npm start
```

Les migrations sont versionnées et vérifiées par une empreinte. Une migration déjà appliquée puis modifiée bloque `db:migrate` au lieu d'abîmer la base.

## 5. Sauvegarde et restauration

```sh
npm run db:backup                              # → sauvegardes/bibliotheque-AAAAMMJJ-HHMMSS.sauv
npm run db:backup -- /chemin/choisi.sauv
```

- Le fichier est **chiffré** en AES-256-GCM avec `BACKUP_ENCRYPTION_KEY`. Sans la clé, il est illisible. Toute modification du fichier est détectée.
- Les sessions ne sont pas sauvegardées. Après une restauration, chacun se reconnecte.
- À planifier **chaque nuit**, avec une copie **hors du serveur**. Conservation suggérée : 30 jours. Une sauvegarde contient des données personnelles : elle suit les mêmes règles de durée de conservation (ADR-006).

Restauration, par exemple sur un serveur neuf :

```sh
npm run db:roles                               # base NEUVE et vide, rôles
npm run db:restore -- /chemin/fichier.sauv     # refusée si la base n'est pas vide
npm run db:migrate                             # doit annoncer qu'il n'y a rien à appliquer
```

La restauration vérifie l'intégrité du fichier **avant** d'écrire quoi que ce soit, puis s'exécute en une seule transaction : en cas d'échec, rien n'est restauré. **Testez une restauration au moins une fois par trimestre** : une sauvegarde jamais restaurée n'est pas une sauvegarde.

## 6. Purge quotidienne (RGPD, ADR-006)

```sh
npm run db:purge -- --dry-run   # affiche ce qui serait supprimé
npm run db:purge                # supprime : suggestions > 12 mois, emprunts rendus > 2 ans
```

À planifier une fois par jour : cron sous Linux, Planificateur de tâches sous Windows.

## 7. HTTPS et proxy inverse

- Le proxy termine TLS et transmet à `http://127.0.0.1:PORT`. Il doit transmettre `X-Forwarded-For` et `X-Forwarded-Proto`.
- L'API envoie déjà HSTS (1 an), la CSP (ADR-003, avec `upgrade-insecure-requests`), `Referrer-Policy` et `Permissions-Policy`. Le proxy ne doit pas les retirer.
- Le port de l'API et celui de PostgreSQL ne doivent **pas** être joignables depuis Internet.

Exemple minimal pour nginx :

```nginx
server {
  listen 443 ssl;
  server_name bibliotheque.example.test;
  # ssl_certificate … ; ssl_certificate_key … ;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

## 8. Vérifications après déploiement

1. `GET /api/health` renvoie 200 `{"status":"ok"}`.
2. La page d'accueil s'affiche. Dans les outils du navigateur (F12), l'onglet Réseau montre l'en-tête `Content-Security-Policy` et la console n'affiche aucune violation CSP.
3. `http://…` redirige vers `https://…`. C'est le rôle du proxy.
4. Une connexion bibliothécaire fonctionne. Après 20 essais faux, la réponse est 429 `RATE_LIMITED`.
5. `/.env` et `/assets/../.env` ne renvoient jamais le contenu du `.env`.
6. Une sauvegarde se crée, puis se restaure dans une base de test (section 5).
7. `npm audit --omit=dev` ne signale aucune vulnérabilité.
8. Le build affiche un fichier `assets/index-….js` d'environ **310 ko**. S'il fait plus de 550 ko, c'est un build de développement : `NODE_ENV=development` était exporté dans le terminal au moment de `npm run build`. Il faut le retirer et reconstruire.

## 9. Validation automatisée (avant livraison)

La validation de livraison du jalon 8 a été rejouée dans une **copie propre** du projet : sans `node_modules`, sans `dist`, sans `.env` copié. Elle a utilisé des bases temporaires, supprimées à la fin, et a enchaîné :

`npm ci` → `db:roles` → `db:migrate` → `db:seed` → tests → lint → build → API servant le build → parcours Playwright → sauvegarde → restauration → comparaison des données.

Pour rejouer les parcours de navigateur contre l'API qui sert le build :

```sh
# API démarrée avec FRONTEND_DIST_DIR, sur le port 3100 par exemple.
E2E_BASE_URL=http://localhost:3100 npm run test:e2e   # depuis le dossier du frontend
```
