# Modèle de données

Statut : **MLD complété proposé — à valider par l'humain** (ADR-002, ADR-003, ADR-004, ADR-006).

## MLD fourni — schema_mld_bd.docx (référence modifiée, non modifié)

La table `Suggestions` est explicitement introduite dans l'analyse du schéma :
elle contient l'identifiant entier de la suggestion, sa date-heure, le nombre de demandes
de suggestion et le lien vers le client. La relation `Associer` relie directement chaque
suggestion aux livres proposés.

```text
Client   = (Numero_National VARCHAR(50), Nom VARCHAR(50), Prenom VARCHAR(50),
            Adresse VARCHAR(50), _Rue VARCHAR(50), _Numero VARCHAR(50),
            _Code_Postal VARCHAR(50), _Commune VARCHAR(50), Adresse_mail VARCHAR(50));
Livre    = (ISBN VARCHAR(50), Titre VARCHAR(50), Auteur_1_n_ VARCHAR(50),
            Categorie VARCHAR(50));
Auteur   = (Id VARCHAR(50), Nom VARCHAR(50), Prenom VARCHAR(50));
Emprunt  = (Numero_emprunt VARCHAR(50), Date_Emprunt VARCHAR(50),
            #Numero_National);
Exemplaires = (Numero_exemplaire INT, maison_edition VARCHAR(50), #ISBN);
Ecrit    = (#ISBN, #Id);
Concerne = (#Numero_emprunt, #Numero_exemplaire, Date_retour_0_1_ VARCHAR(50));
Suggestions = (id_suggestion INT, Date_heure DATETIME,
               nombre_demande_suggestion VARCHAR(50), #Numero_National);
Associer = (#ISBN, #id_suggestion);
```

## Écarts relevés dans le MLD fourni

| Point | Constat | Proposition | Raison |
|---|---|---|---|
| Clé de `Client` | `Numero_National` sert de clé primaire et de clé étrangère dans `Emprunt` | Clé technique `Id_Client` (UUID) ; numéro national conservé, chiffré | RGPD (donnée très sensible propagée partout), A01 (identifiant prévisible dans les URL) |
| `Adresse` | Attribut composé conservé à côté de ses composantes `_Rue`, `_Numero`… | Ne garder que les composantes | Redondance |
| `Livre.Auteur_1_n_` | Doublon de la relation `Ecrit` | Supprimer la colonne, utiliser `Ecrit` | Redondance, incohérences |
| Livres et copies | Un titre est confondu avec ses exemplaires | Ajouter une entité `Exemplaire` | Permet de gérer plusieurs copies du même livre |
| Retour | La date de retour est absente de l'entité `Emprunt` | La porter dans `Concerne` avec l'exemplaire emprunté | Respecte le nouveau schéma où la relation concerne un exemplaire |
| Dates | Stockées en `VARCHAR(50)` | `DATE` / `TIMESTAMPTZ` | Comparaisons, calcul du délai de 24 h, validation |
| `Categorie` | Texte libre | Table `Categorie` de référence | Valeurs cohérentes, filtre fiable, prompt borné |
| Longueurs | `VARCHAR(50)` partout (titre, e-mail…) | Longueurs adaptées (titre 255, e-mail 254, ISBN 13) | Données réelles tronquées sinon |
| Authentification | Aucune table de comptes | Table `Compte` (ADR-004) | A07 |
| `Suggestions` | `id_suggestion`, `Date_heure`, `nombre_demande_suggestion` et clé étrangère vers `Numero_National` | Conserver les trois attributs avec des types adaptés ; remplacer `Numero_National` par `Id_Client` (UUID) ; utiliser `Associer` vers `Livre` | Clarté des données, RGPD, cohérence des clés et intégrité référentielle |
| `nombre_demande_suggestion` | Stocké en `VARCHAR(50)` | Le typer `SMALLINT` avec contrôle entre 1 et 3 | Comparaisons et quota fiables |

## MLD complété proposé

```text
Categorie   = (Id_Categorie SMALLINT, Libelle VARCHAR(50) UNIQUE);

Client      = (Id_Client UUID, Numero_National_Chiffre BYTEA, Numero_National_Empreinte CHAR(64) UNIQUE,
               Nom VARCHAR(100), Prenom VARCHAR(100), Rue VARCHAR(150), Numero VARCHAR(10),
               Code_Postal VARCHAR(10), Commune VARCHAR(100), Adresse_mail VARCHAR(254) UNIQUE,
               Date_Creation TIMESTAMPTZ);

Livre       = (ISBN VARCHAR(13), Titre VARCHAR(255), Retire BOOLEAN,
               #Id_Categorie);

Auteur      = (Id_Auteur UUID, Nom VARCHAR(100), Prenom VARCHAR(100));

Ecrit       = (#ISBN, #Id_Auteur);

Exemplaire  = (Id_Exemplaire UUID, Numero_Exemplaire INT,
               Maison_Edition VARCHAR(100), #ISBN);

Emprunt     = (Id_Emprunt UUID, Numero_Emprunt VARCHAR(50) UNIQUE,
               Date_Emprunt DATE, #Id_Client);

Concerne    = (#Id_Emprunt, #Id_Exemplaire, Date_Retour DATE NULL);

Compte      = (Id_Compte UUID, Email VARCHAR(254) UNIQUE, Mot_De_Passe_Hash VARCHAR(255),
               Role VARCHAR(20) CHECK IN ('client','bibliothecaire'), Actif BOOLEAN,
               #Id_Client NULL, Date_Creation TIMESTAMPTZ, Derniere_Connexion TIMESTAMPTZ NULL);

Suggestions = (Id_Suggestion INT GENERATED ALWAYS AS IDENTITY,
               Date_Heure TIMESTAMPTZ, Nombre_Demande_Suggestion SMALLINT CHECK 1..3,
               #Id_Client);

Associer    = (#Id_Suggestion, #ISBN,
               PRIMARY KEY (Id_Suggestion, ISBN));

-- Table technique de sessions, gérée par connect-pg-simple (ADR-004)
Session     = (Sid VARCHAR, Sess JSON, Expire TIMESTAMPTZ);
```

## Règles d'intégrité

- `Concerne` : au plus un emprunt **en cours** (`Date_Retour IS NULL`) par exemplaire (index unique partiel) ; `Date_Retour >= Emprunt.Date_Emprunt`.
- `Exemplaire` : contrainte unique sur `(ISBN, Numero_Exemplaire)`.
- `Livre.Retire` remplace la suppression physique ; un livre retiré n'a plus d'exemplaire disponible.
- `Compte` : un compte `client` a un `Id_Client` ; un compte `bibliothecaire` n'en a pas.
- `Associer` : association entre une suggestion et les livres proposés ; la clé primaire est `(Id_Suggestion, ISBN)`. Chaque lien doit référencer une suggestion et un livre existants.
- `Suggestions` : index sur `(Id_Client, Date_Heure)` pour le calcul du quota.
- `Nombre_Demande_Suggestion` : numéro de la demande dans la fenêtre glissante (1 à 3).
- `Numero_National_Empreinte` : HMAC-SHA-256 du numéro national (clé dérivée de `DATA_ENCRYPTION_KEY`) pour rechercher et garantir l'unicité sans déchiffrer.
- Suppression d'un client : à définir avec la politique de conservation (ADR-006) — anonymisation plutôt que suppression en cascade des emprunts.

## Calcul du quota de recommandations (F6)

```text
essais_24h = COUNT(*) FROM Suggestions
             WHERE Id_Client = :client AND Date_Heure > now() - interval '24 hours'
si essais_24h >= 3 → refus 429, prochaine_disponibilite = MIN(Date_Heure) de la fenêtre + 24 h
sinon → Nombre_Demande_Suggestion = essais_24h + 1
```

Exécuté dans une transaction avec `SELECT ... FOR UPDATE` sur la ligne `Client` pour empêcher deux demandes simultanées de dépasser le quota.
