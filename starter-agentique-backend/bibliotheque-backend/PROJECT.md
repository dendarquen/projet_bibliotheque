# Bibliothèque — Backend (API de gestion des emprunts et recommandations IA)

## Objectif

Fournir l'API qui gère le catalogue, les clients et les emprunts d'une bibliothèque, et qui propose à chaque client emprunteur des recommandations d'emprunts générées par OpenAI à partir de ses emprunts précédents et des catégories des livres empruntés.

Le backend est le seul intermédiaire entre le frontend (React), la base de données et OpenAI. Il :

- détient la clé OpenAI (dans `.env`, jamais exposée) ;
- définit et limite les actions effectuées sur OpenAI (une seule action autorisée : générer des recommandations d'emprunt) ;
- applique toutes les règles d'accès et les règles métier ;
- protège les données personnelles des clients conformément au RGPD.

## Utilisateurs

- **Client emprunteur** : consulter le catalogue, consulter ses propres emprunts, demander des recommandations (3 essais maximum par 24 h), consulter ses suggestions passées.
- **Bibliothécaire** : gérer le catalogue (livres, auteurs, catégories), les fiches clients et les emprunts/retours.
- **Administrateur technique** (hors application) : déploie, configure, consulte les journaux de sécurité.

## Fonctionnalités

### F1 — Authentification et sessions

Un utilisateur se connecte avec son adresse e-mail et son mot de passe ; il obtient une session portée par un cookie protégé.

Critères d'acceptation :

- [ ] Une connexion valide renvoie 200 et pose un cookie `HttpOnly`, `Secure` (hors développement local), `SameSite=Strict` ; un nouvel identifiant de session est généré à chaque connexion.
- [ ] Une connexion invalide renvoie 401 avec un message générique identique que l'e-mail existe ou non.
- [ ] Après 5 échecs pour un même compte ou 20 pour une même IP en 15 minutes, les tentatives suivantes sont refusées (429) et l'événement est journalisé.
- [ ] La déconnexion invalide la session côté serveur ; le cookie précédent ne donne plus accès à rien.
- [ ] Les mots de passe sont stockés hachés avec Argon2id ; un mot de passe de moins de 12 caractères ou présent dans une liste de mots de passe compromis est refusé à la création.
- [ ] Toute route autre que `/api/auth/login` et `/api/health` renvoie 401 sans session valide (refus par défaut).

### F2 — Consultation du catalogue

Un utilisateur connecté consulte et recherche les livres (titre, auteur, catégorie).

Critères d'acceptation :

- [ ] La liste est paginée (20 par page, 100 maximum) et filtrable par catégorie et par texte.
- [ ] Un paramètre invalide (page négative, catégorie inconnue, texte > 100 caractères) renvoie 400 avec un message clair.
- [ ] Un ISBN inexistant renvoie 404.

### F3 — Gestion du catalogue (bibliothécaire)

Le bibliothécaire crée, modifie et retire des livres et des auteurs.

Critères d'acceptation :

- [ ] Seul le rôle `bibliothecaire` peut créer, modifier ou retirer ; un client reçoit 403.
- [ ] L'ISBN est validé (ISBN-10 ou ISBN-13, somme de contrôle) ; la catégorie appartient à la liste des catégories.
- [ ] Chaque livre peut avoir plusieurs exemplaires identifiés par leur numéro et leur maison d'édition.
- [ ] Un livre ayant des emprunts ne peut pas être supprimé physiquement (409) : il est marqué retiré.

### F4 — Gestion des clients (bibliothécaire)

Le bibliothécaire crée et met à jour les fiches clients.

Critères d'acceptation :

- [ ] Seul le rôle `bibliothecaire` accède aux fiches clients ; un client ne voit que sa propre fiche via `/api/me`.
- [ ] Les clients sont identifiés dans l'API par un identifiant opaque (UUID), jamais par le numéro national.
- [ ] Le numéro national est chiffré en base et n'est jamais renvoyé en clair dans une liste ; il n'apparaît dans aucun journal.
- [ ] Les entrées (e-mail, code postal, longueurs) sont validées côté serveur.

### F5 — Gestion des emprunts

Le bibliothécaire enregistre un emprunt et son retour ; le client consulte ses propres emprunts.

Critères d'acceptation :

- [ ] Un exemplaire déjà emprunté et non rendu ne peut pas être emprunté à nouveau (409).
- [ ] Un emprunt sélectionne un exemplaire disponible du livre demandé ; s'il n'en reste aucun, la demande renvoie 409.
- [ ] La date de retour portée par `Concerne` ne peut pas être antérieure à la date d'emprunt (400).
- [ ] Un exemplaire emprunté sur une période ne peut pas être emprunté sur une période qui englobe ou recouvre la précédente (prêt antidaté avant le dernier retour → 409 ; le jour même du retour est permis).
- [ ] `GET /api/me/loans` ne renvoie que les emprunts du client connecté ; demander l'emprunt d'un autre client renvoie 404 (pas d'information sur son existence).

### F6 — Recommandations d'emprunts par IA

Un client demande des recommandations ; le backend construit une demande minimale pour OpenAI à partir de ses emprunts précédents et de leurs catégories, valide la réponse et l'enregistre dans la table `Suggestions`, liée aux livres proposés par la relation `Associer`.

Critères d'acceptation :

- [ ] Seul un client authentifié peut demander des recommandations, et uniquement pour lui-même (l'identité vient de la session, jamais du corps de la requête).
- [ ] Un client peut effectuer au maximum **3 essais par période glissante de 24 heures** ; le 4ᵉ essai renvoie 429 avec la date/heure à partir de laquelle une nouvelle demande sera possible et un message l'invitant à patienter.
- [ ] Le quota est vérifié et l'essai enregistré dans une même transaction (deux requêtes simultanées ne permettent pas de dépasser 3).
- [ ] Chaque suggestion est stockée avec sa date-heure, son numéro d'essai (1 à 3) dans la fenêtre de 24 h, le client concerné ; les ISBN proposés sont enregistrés dans `Associer`.
- [ ] Seuls des livres existant dans le catalogue et non déjà empruntés par le client sont proposés ; tout ISBN renvoyé par l'IA et absent du catalogue est écarté.
- [ ] Aucune donnée d'identification (nom, prénom, adresse, e-mail, numéro national) n'est transmise à OpenAI : uniquement titres et catégories des livres empruntés et la liste des livres candidats.
- [ ] Un client sans emprunt reçoit un message explicite (pas d'appel à OpenAI, essai non décompté).
- [ ] En cas d'erreur ou de délai dépassé chez OpenAI, le client reçoit un message neutre (503) ; aucun détail interne n'est exposé.
- [ ] `GET /api/me/recommendations/quota` indique les essais restants et la prochaine disponibilité.

### F7 — Journalisation de sécurité et gestion des erreurs

Critères d'acceptation :

- [ ] Les événements de sécurité (connexion réussie/échouée, blocage, refus 401/403, dépassement de quota, erreurs OpenAI) sont journalisés en JSON avec horodatage, type, identifiant opaque d'utilisateur, IP, identifiant de requête.
- [ ] Les journaux ne contiennent jamais : mot de passe, cookie, jeton, clé API, en-tête `Authorization`, numéro national, prompt ou réponse OpenAI.
- [ ] Toute erreur non prévue renvoie une réponse générique `{ "error": { "code": "INTERNAL_ERROR", "message": "..." } }` sans trace de pile ni requête SQL.
- [ ] `POST /api/client-errors` accepte les erreurs remontées par le frontend (taille bornée, débit limité, sans données sensibles).

## Hors périmètre

- Interface utilisateur (projet frontend séparé).
- Paiements, amendes de retard, réservations.
- Autres usages d'OpenAI que la recommandation d'emprunts (chat libre, résumé de livres…).
- Inscription en libre-service des clients (création des comptes par le bibliothécaire).
- Exercice automatisé des droits RGPD (export, effacement) : à traiter dans une version ultérieure, la procédure manuelle est documentée.

## Contraintes

- Node.js (framework choisi : Express, voir ADR-001), base PostgreSQL (ADR-002).
- Sécurité : OWASP Top 10 (2025), voir `docs/rules/security.md` et `docs/threat-model.md`.
- RGPD : minimisation, chiffrement des données sensibles, durée de conservation définie, pas de données réelles en développement (ADR-006).
- Secrets uniquement dans `.env` (ignoré par Git) ; `.env.example` sans valeur réelle.
- Le MLD fourni comprend la table `Suggestions` (ADR-003) et est complété par une table de comptes (ADR-004).
