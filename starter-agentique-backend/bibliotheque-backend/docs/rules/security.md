# Règles de sécurité — Backend

Principe : **toute sécurité réelle se joue au backend**. Le frontend n'apporte que du confort et une défense en profondeur ; un attaquant peut appeler l'API directement.

## Secrets

- Les secrets (clé OpenAI, `SESSION_SECRET`, `DATA_ENCRYPTION_KEY`, mot de passe de la base) se trouvent uniquement dans `.env` en local, et dans le gestionnaire de secrets de l'hébergeur en production.
- `.env` est listé dans `.gitignore` et n'est jamais commité, lu ni affiché par un agent.
- `.env.example` liste les variables attendues, sans valeur réelle.
- Aucun secret dans le code, les commentaires, les journaux, les réponses HTTP, la documentation ou les demandes faites à un agent.
- Ne jamais afficher ni journaliser une clé, un jeton, un cookie, un en-tête `Authorization` ou une configuration secrète.
- Au démarrage, la configuration est validée : une variable obligatoire absente arrête le serveur avec un message qui nomme la variable, sans afficher de valeur.
- Un secret exposé (commité, affiché, collé dans une conversation) est considéré comme compromis : il est révoqué puis remplacé.

## Données personnelles (RGPD)

- Uniquement des données fictives dans le projet, les tests, les jeux d'essai et les demandes faites aux agents.
- Minimisation : ne collecter, ne renvoyer et ne transmettre que les champs nécessaires à chaque usage.
- Le numéro national est chiffré au repos (chiffrement applicatif AES-256-GCM) et n'est jamais utilisé comme identifiant dans l'API ni dans les journaux.
- Aucune donnée d'identification d'un client n'est envoyée à OpenAI (voir « Appels à OpenAI »).
- Les durées de conservation (emprunts, suggestions, journaux) sont définies dans ADR-006 et appliquées.

## Appels à OpenAI

- Une seule action autorisée : générer des recommandations d'emprunts (F6). Aucun endpoint ne relaie un prompt libre fourni par l'utilisateur.
- Le prompt est construit par le serveur à partir de données de la base ; aucune saisie utilisateur n'y est insérée.
- Données transmises : titres et catégories des livres empruntés, liste bornée de livres candidats (ISBN, titre, catégorie). Rien d'autre.
- Entrées bornées avant l'appel : 50 emprunts maximum, 100 candidats maximum ; `max_tokens` et délai (`OPENAI_TIMEOUT_MS`) fixés.
- La réponse est traitée comme non fiable : format JSON imposé, validée par schéma, ISBN filtrés contre la liste des candidats. Aucun contenu de la réponse n'est exécuté ni interprété.
- Les appels sortants ne visent que `api.openai.com` (liste blanche, protection SSRF) ; aucune URL n'est construite à partir d'une donnée utilisateur.
- Les prompts et réponses ne sont pas journalisés par défaut.
- Les erreurs du fournisseur sont traduites en message neutre (503), sans détail interne.
- Les conditions de traitement des données d'OpenAI (rétention, entraînement, localisation, contrat de sous-traitance) sont vérifiées par l'humain avant tout envoi de données réelles.

## Contrôle d'accès (A01)

- Refus par défaut : toute route exige une session valide, sauf exceptions listées dans `docs/api-contract.md`.
- Autorisation vérifiée à chaque requête, par rôle (`client`, `bibliothecaire`) et par propriété de l'objet (un client n'accède qu'à ses emprunts et suggestions).
- L'identité vient toujours de la session, jamais d'un paramètre de requête ou du corps.
- Un objet qui n'appartient pas à l'utilisateur renvoie 404 (ne pas révéler son existence).
- Identifiants exposés non prédictibles (UUID) pour les clients et les emprunts. Les suggestions gardent l'entier `id_suggestion` du MLD : elles ne sont accessibles que via `/api/me/recommendations`, filtrées sur le client de la session.

## Configuration (A02)

- `NODE_ENV=production` en production ; aucun mode debug, aucune route de test, aucun compte par défaut.
- En-têtes de sécurité via Helmet ; `x-powered-by` désactivé.
- CORS limité à `FRONTEND_ORIGIN`, avec `credentials: true` ; aucune origine générique `*`.
- Erreurs génériques sans trace de pile, sans requête SQL, sans nom de table.
- L'utilisateur PostgreSQL de l'application n'a que les droits nécessaires (pas de superutilisateur, pas de `DROP`).

## Dépendances (A03)

- Aucune dépendance ajoutée sans validation humaine.
- Avant d'en accepter une : vérifier qu'elle existe sous ce nom exact (attention au typosquatting), qu'elle est maintenue et qu'elle est réellement nécessaire.
- Versions figées (`package-lock.json` commité, `npm ci` en CI) ; `npm audit` sans vulnérabilité haute ou critique avant fusion.
- Inventaire des composants (SBOM, `npm sbom`) régénéré à chaque modification de dépendances.

## Cryptographie (A04)

- HTTPS / TLS ≥ 1.2 en production (terminé par le proxy ou l'hébergeur) ; cookie `Secure`.
- Mots de passe hachés avec Argon2id. MD5 et SHA-1 interdits.
- Données sensibles au repos chiffrées (numéro national) ; sauvegardes chiffrées.

## Injection (A05)

- Requêtes SQL exclusivement paramétrées (`$1`, `$2`…) ; aucune concaténation de données dans une requête. Les noms de colonnes de tri proviennent d'une liste blanche.
- Validation de toutes les entrées côté serveur (schémas : types, longueurs, formats, valeurs autorisées) ; champs inconnus rejetés.
- Aucune commande système construite à partir de données utilisateur.
- Les réponses sont en JSON (`Content-Type: application/json`) ; le backend ne génère pas de HTML.

## Conception (A06)

- Chaque fonctionnalité sensible a ses cas d'abus dans `docs/threat-model.md`, testés.
- Règles métier appliquées côté serveur : quota de 3 recommandations / 24 h glissantes, unicité d'un emprunt en cours par exemplaire (`Concerne`).
- Limitation de débit sur la connexion, les recommandations et la remontée d'erreurs client.
- Taille des corps de requête limitée (ex. 10 ko).

## Authentification (A07)

- Argon2id, longueur minimale 12, refus des mots de passe compromis connus.
- Limitation des échecs par compte et par IP ; message d'échec générique.
- Nouvelle session à la connexion (régénération), invalidation côté serveur à la déconnexion, expiration d'inactivité (30 min) et absolue (8 h).
- Cookie de session `HttpOnly`, `Secure`, `SameSite=Strict`. Vérification de l'en-tête `Origin` sur les requêtes modifiantes (CSRF).
- Authentification multifacteur pour le rôle `bibliothecaire` : prévue (voir STATUS), à décider par l'humain.

## Intégrité (A08)

- Ne jamais désérialiser de données non fiables autrement qu'avec `JSON.parse` suivi d'une validation par schéma.
- Ne jamais faire confiance à une donnée venant du client (rôle, identifiant, nombre d'essais, prix…).
- Pipeline CI protégé ; installation par `npm ci` depuis le fichier de verrouillage.

## Journalisation (A09)

- Événements de sécurité journalisés en JSON structuré avec contexte (type, horodatage, identifiant opaque, IP, identifiant de requête).
- Pas de bavardage : aucune donnée personnelle, aucun secret, aucun prompt ; messages courts.
- Journaux protégés (droits d'accès restreints, hors dépôt, rotation).
- Alertes sur schémas d'attaque (rafale d'échecs de connexion, de 403, de 429) ; vérifier que l'alerte arrive bien à quelqu'un.

## Situations anormales (A10)

- Gestionnaire d'erreurs centralisé (middleware Express) ; aucune exception non gérée ne fait tomber le serveur sans journalisation.
- Échec sûr : si la base, la session ou la configuration est indisponible, l'accès est refusé (jamais ouvert).
- Délais et limites de ressources : timeout OpenAI, timeout base, pagination bornée, taille de corps bornée.
- Tests des cas limites (valeurs vides, très longues, types inattendus, concurrence).
