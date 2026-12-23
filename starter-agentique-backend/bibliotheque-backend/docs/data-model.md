# Modèle de données

Statut : **MLD complété validé par l'humain le 2026-12-14** (ADR-002, ADR-003, ADR-004, ADR-006).

## MLD fourni — schema_mld_bd.pdf (référence, non modifié)

Le schéma de référence comprend neuf relations. Un livre (titre) possède plusieurs
`Exemplaires` ; un `Emprunt` concerne un ou plusieurs exemplaires via `Concerne`, qui porte
la date de retour. La table `Suggestions` enregistre chaque demande de recommandation d'un
client et la relation `Associer` la relie aux livres proposés.

```text
Client      = (Numero_National VARCHAR(50), Nom VARCHAR(50), Prenom VARCHAR(50),
               Adresse VARCHAR(50), _Rue VARCHAR(50), _Numero VARCHAR(50),
               _Code_Postal VARCHAR(50), _Commune VARCHAR(50), Adresse_mail VARCHAR(50));
Livre       = (ISBN VARCHAR(50), Titre VARCHAR(50), Auteur_1_n_ VARCHAR(50),
               Categorie VARCHAR(50));
Auteur      = (Id VARCHAR(50), Nom VARCHAR(50), Prenom VARCHAR(50));
Emprunt     = (Numero_emprunt VARCHAR(50), Date_Emprunt VARCHAR(50),
               #Numero_National);
Exemplaires = (Numero_exemplaire INT, maison_edition VARCHAR(50), #ISBN);
Suggestions = (id_suggestion INT, Date_heure DATETIME,
               nombre_demande_suggestion INT, #Numero_National);
Ecrit       = (#ISBN, #Id);
Concerne    = (#Numero_emprunt, #Numero_exemplaire, Date_retour_0_1_ VARCHAR(50));
Associer    = (#ISBN, #id_suggestion);
```

## Écarts relevés dans le MLD fourni

| Point | Constat | Proposition | Raison |
|---|---|---|---|
| Clé de `Client` | `Numero_National` sert de clé primaire et de clé étrangère dans `Emprunt` et `Suggestions` | Clé technique `Id_Client` (UUID) ; numéro national conservé, chiffré | RGPD (donnée très sensible propagée partout), A01 (identifiant prévisible dans les URL) |
| `Adresse` | Attribut composé conservé à côté de ses composantes `_Rue`, `_Numero`… | Ne garder que les composantes | Redondance |
| `Livre.Auteur_1_n_` | Doublon de la relation `Ecrit` | Supprimer la colonne, utiliser `Ecrit` | Redondance, incohérences |
| Clé de `Exemplaires` | `Numero_exemplaire` seul ne distingue pas les copies de livres différents (copie n° 1 de chaque ISBN) | Clé technique `Id_Exemplaire` (UUID) ; unicité de `(ISBN, Numero_Exemplaire)` ; `Concerne` référence `Id_Exemplaire` | Intégrité référentielle de `Concerne` |
| Clé de `Emprunt` | `Numero_emprunt` en texte libre | Clé technique `Id_Emprunt` (UUID) ; `Numero_Emprunt` conservé, unique | Identifiant non prédictible exposé par l'API (A01) |
| Dates | `Date_Emprunt`, `Date_retour_0_1_` en `VARCHAR(50)` ; `Date_heure` en `DATETIME` | `DATE` pour les emprunts et retours, `TIMESTAMPTZ` pour les suggestions | Comparaisons, calcul du délai de 24 h, validation |
| `Categorie` | Texte libre | Table `Categorie` de référence | Valeurs cohérentes, filtre fiable, prompt borné |
| Longueurs | `VARCHAR(50)` partout (titre, e-mail…) | Longueurs adaptées (titre 255, e-mail 254, ISBN 13) | Données réelles tronquées sinon |
| Authentification | Aucune table de comptes | Table `Compte` (ADR-004) | A07 |
| `Suggestions` | Clé étrangère vers `Numero_National` | Référencer `Id_Client` (UUID) ; conserver `id_suggestion` (entier généré) et `nombre_demande_suggestion` | RGPD, cohérence des clés |
| `nombre_demande_suggestion` | `INT` sans borne | `SMALLINT` avec contrôle entre 1 et 3 | Quota de 3 essais par 24 h garanti en base |

## MLD complété proposé

```text
Categorie   = (Id_Categorie SMALLINT, Libelle VARCHAR(50) UNIQUE);

Client      = (Id_Client UUID, Numero_National_Chiffre BYTEA, Numero_National_Empreinte CHAR(64) UNIQUE,
               Nom VARCHAR(100), Prenom VARCHAR(100), Rue VARCHAR(150), Numero VARCHAR(10),
               Code_Postal VARCHAR(10), Commune VARCHAR(100), Adresse_mail VARCHAR(254) UNIQUE,
               Date_Creation TIMESTAMPTZ);

Livre       = (ISBN VARCHAR(13), Titre VARCHAR(255), Retire BOOLEAN,
               #Id_Categorie, Resume VARCHAR(1000) NULL);
               -- Resume : migration 004 (demande du 2026-12-16), ajout au MLD validé

Auteur      = (Id_Auteur UUID, Nom VARCHAR(100), Prenom VARCHAR(100),
               Style_Ecriture VARCHAR(500) NULL);
               -- Style_Ecriture : migration 005 (demande du 2026-12-16), ajout au MLD validé

Ecrit       = (#ISBN, #Id_Auteur);

Exemplaire  = (Id_Exemplaire UUID, Numero_Exemplaire INT,
               Maison_Edition VARCHAR(100), #ISBN);

Emprunt     = (Id_Emprunt UUID, Numero_Emprunt VARCHAR(50) UNIQUE,
               Date_Emprunt DATE, #Id_Client);

Concerne    = (#Id_Emprunt, #Id_Exemplaire, Date_Retour DATE NULL,
               PRIMARY KEY (Id_Emprunt, Id_Exemplaire));

Compte      = (Id_Compte UUID, Email VARCHAR(254) UNIQUE, Mot_De_Passe_Hash VARCHAR(255),
               Role VARCHAR(20) CHECK IN ('client','bibliothecaire'), Actif BOOLEAN,
               #Id_Client NULL, Date_Creation TIMESTAMPTZ, Derniere_Connexion TIMESTAMPTZ NULL,
               Echecs_Connexion SMALLINT ≥ 0, Verrouille_Jusqu_A TIMESTAMPTZ NULL);
               -- deux dernières colonnes : migration 003, verrouillage après 5 échecs (AB9)

Suggestions = (Id_Suggestion INT GENERATED ALWAYS AS IDENTITY,
               Date_Heure TIMESTAMPTZ, Nombre_Demande_Suggestion SMALLINT CHECK 1..3,
               #Id_Client);

Associer    = (#Id_Suggestion, #ISBN,
               PRIMARY KEY (Id_Suggestion, ISBN));

Liste_Souhaits = (Id_Liste UUID, Date_Heure TIMESTAMPTZ, #Id_Client,
               Date_Traitement TIMESTAMPTZ NULL, #Id_Compte_Traitement NULL);
               -- migration 006 (demande du 2026-12-18) ; traitement : migration 007

Souhaite    = (#Id_Liste, #ISBN, Rang SMALLINT CHECK 1..10,
               Resultat VARCHAR(12) NULL CHECK IN ('reserve','non_honore'),
               PRIMARY KEY (Id_Liste, ISBN), UNIQUE (Id_Liste, Rang));

Reservation = (Id_Reservation UUID, #Id_Exemplaire, #Id_Client, #(Id_Liste, ISBN),
               Date_Reservation TIMESTAMPTZ, Date_Expiration TIMESTAMPTZ (+7 jours),
               Date_Fin TIMESTAMPTZ NULL, Motif_Fin VARCHAR(10) NULL
               CHECK IN ('emprunte','annule','expire'));
               -- migration 007 (demande du 2026-12-18), ajout au MLD validé

-- Table technique de sessions, gérée par connect-pg-simple (ADR-004)
Session     = (Sid VARCHAR, Sess JSON, Expire TIMESTAMPTZ);
```

## Règles d'intégrité

- `Concerne` : au plus un emprunt **en cours** (`Date_Retour IS NULL`) par exemplaire (index unique partiel sur `Id_Exemplaire`) ; `Date_Retour >= Emprunt.Date_Emprunt`.
- `Concerne` (migration 010, demande du 2026-12-23) : les périodes d'emprunt d'un même exemplaire (de `Emprunt.Date_Emprunt` à `Date_Retour`, sans fin si en cours) ne se recouvrent pas ; un retour et un nouveau prêt le même jour sont permis. Déclencheurs `concerne_verifier_periode` (création, retour) et `emprunt_verifier_periode` (correction de la date d'emprunt), contrainte nommée `concerne_periodes_disjointes`.
- `Exemplaire` : contrainte unique sur `(ISBN, Numero_Exemplaire)`.
- `Livre.Retire` remplace la suppression physique ; un livre retiré n'a plus d'exemplaire disponible.
- `Auteur.Style_Ecriture` (migration 005) : facultatif ; `NULL` = pas de description, jamais une chaîne vide ou faite d'espaces (contrainte `auteur_style_non_vide`). Écart au MLD validé, ajouté à la demande de l'humain le 2026-12-16.
- `Livre.Resume` (migration 004) : facultatif ; `NULL` = pas de résumé, jamais une chaîne vide ou faite d'espaces (contrainte `livre_resume_non_vide`). Écart au MLD validé le 2026-12-14, ajouté à la demande de l'humain le 2026-12-16.
- `Compte` : un compte `client` a un `Id_Client` ; un compte `bibliothecaire` n'en a pas.
- `Compte.Mot_De_Passe_Provisoire_Expire` et `Compte.Version_Mot_De_Passe` (migration 008, audit OWASP du 2026-12-21) : une date d'expiration = mot de passe **provisoire** remis au guichet (7 jours, à changer avant toute autre action ; réservé aux comptes `client`, contrainte `compte_provisoire_client`) ; `NULL` = mot de passe choisi. La version (≥ 1) augmente à chaque changement ou réinitialisation : une session ouverte avec une version antérieure est refusée. Écart au MLD validé.
- Double authentification (migration 009, audit OWASP du 2026-12-21, 7.2) : `Compte.Totp_Secret_Chiffre` (clé TOTP chiffrée AES-256-GCM, sous-clé dérivée de `DATA_ENCRYPTION_KEY`), `Compte.Totp_Actif`, `Compte.Totp_Dernier_Pas` (dernière période de 30 s acceptée : un code ne sert qu'une fois) ; réservés au compte `bibliothecaire` (contrainte `compte_totp_bibliothecaire`). Table `Code_Secours` (`Id_Code_Secours`, `Id_Compte` → `Compte` CASCADE, `Code_Empreinte` HMAC-SHA-256 à clé hors base, `Date_Creation`, `Date_Utilisation` : `NULL` = encore utilisable), unique par `(Id_Compte, Code_Empreinte)`. Écart au MLD validé.
- `Associer` : association entre une suggestion et les livres proposés ; la clé primaire est `(Id_Suggestion, ISBN)`. Chaque lien doit référencer une suggestion et un livre existants. La justification renvoyée par l'IA n'est pas stockée.
- `Suggestions` : index sur `(Id_Client, Date_Heure)` pour le calcul du quota.
- `Nombre_Demande_Suggestion` : numéro de la demande dans la fenêtre glissante (1 à 3).
- `Numero_National_Empreinte` : HMAC-SHA-256 du numéro national (clé dérivée de `DATA_ENCRYPTION_KEY`) pour rechercher et garantir l'unicité sans déchiffrer.
- Suppression d'un client : à définir avec la politique de conservation (ADR-006) — anonymisation plutôt que suppression en cascade des emprunts.
- `Liste_Souhaits` (migration 006, demande du 2026-12-18) : une ligne par liste **validée** par un client ; `Date_Heure` posée par la base (`DEFAULT now()`) ordonne les listes de tous les clients (index sur `Date_Heure`, et sur `(Id_Client, Date_Heure)` pour l'historique et la limite de 5 listes sur 24 h). Clé UUID exposée par l'API. `RESTRICT` vers `Client` ; purge après 12 mois (ADR-006). Écart au MLD validé.
- `Souhaite` : livres d'une liste, dans l'ordre du client (`Rang` 1 à 10, unique dans la liste) ; `CASCADE` depuis la liste, `RESTRICT` vers `Livre` (un livre souhaité est retiré, pas supprimé). La disponibilité d'un livre au moment de la validation est vérifiée par l'API (vue `livre_disponibilite`), pas par une contrainte : elle change à chaque prêt.
- Traitement des listes (migration 007, demande du 2026-12-18) : `Date_Traitement` et `Id_Compte_Traitement` vides = liste en attente, tous deux remplis = liste actée (contrainte `liste_traitement_coherent`) ; index partiel sur les listes en attente (file premier arrivé, premier servi). `Souhaite.Resultat` : `NULL` tant que la liste n'est pas actée.
- `Reservation` : un exemplaire mis de côté 7 jours pour un client, issu d'une ligne `Souhaite` (`CASCADE` depuis elle, `RESTRICT` vers `Exemplaire` et `Client`). Une réservation est **en cours** si `Date_Fin` est vide et `Date_Expiration` non dépassée (aucune tâche planifiée nécessaire). Au plus une réservation non close par exemplaire (index unique partiel `reservation_une_en_cours_par_exemplaire`) ; les réservations expirées sont closes (motif `expire`) avant chaque traitement. Déclencheurs : pas de réservation d'un exemplaire prêté ou d'un livre retiré (`reservation_verifier`) ; pas de prêt d'un exemplaire réservé pour un autre client (`concerne_verifier_reservation`).
- Vue `exemplaire_disponibilite` (migration 007) : un exemplaire réservé n'est plus `disponible` ; colonnes ajoutées `reserve` et `id_client_reservation`. `livre_disponibilite` en hérite.
- Recherche du catalogue : insensible à la casse et aux accents grâce à l'extension standard `unaccent` (migration 002, décision du 2026-12-15).

## Calcul du quota de recommandations (F6)

```text
essais_24h = COUNT(*) FROM Suggestions
             WHERE Id_Client = :client AND Date_Heure > now() - interval '24 hours'
si essais_24h >= 3 → refus 429, prochaine_disponibilite = MIN(Date_Heure) de la fenêtre + 24 h
sinon → Nombre_Demande_Suggestion = essais_24h + 1
```

Exécuté dans une transaction avec `SELECT ... FOR UPDATE` sur la ligne `Client` pour empêcher deux demandes simultanées de dépasser le quota.
