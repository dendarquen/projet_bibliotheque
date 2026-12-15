-- =============================================================================
-- Migration 001 — Schéma initial du MLD complété (docs/data-model.md, validé le 2026-12-14)
--
-- Comment : une table par relation du MLD, plus les tables techniques Categorie,
-- Compte et session. Noms en minuscules (snake_case) pour éviter les guillemets
-- obligatoires de PostgreSQL sur les identifiants en casse mixte.
-- Pourquoi : la base est la dernière ligne de défense. Toute règle qui peut être
-- exprimée ici (clés, unicité, bornes, disponibilité d'un exemplaire) l'est, afin
-- qu'aucun bug applicatif, script ou accès direct ne puisse produire des données
-- incohérentes.
--
-- Cette migration est exécutée dans une transaction par scripts/migrate.js :
-- en cas d'erreur, rien n'est appliqué. Elle ne doit plus jamais être modifiée
-- une fois appliquée (une empreinte SHA-256 le vérifie) : toute évolution passe
-- par une nouvelle migration numérotée.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- Categorie
-- Pourquoi une table de référence plutôt que le texte libre du MLD : valeurs
-- cohérentes pour le filtre du catalogue et liste bornée transmise à l'IA.
-- -----------------------------------------------------------------------------
CREATE TABLE categorie (
    id_categorie SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    libelle      VARCHAR(50) NOT NULL UNIQUE,
    -- Pourquoi : un libellé vide ou fait d'espaces serait inutilisable dans un filtre.
    CONSTRAINT categorie_libelle_non_vide CHECK (btrim(libelle) <> '')
);


-- -----------------------------------------------------------------------------
-- Client
-- Pourquoi une clé UUID : le numéro national (clé du MLD fourni) est une donnée
-- très sensible (RGPD) et prévisible ; il ne doit ni servir de clé étrangère ni
-- apparaître dans une URL (A01). Il est stocké chiffré (BYTEA), et son empreinte
-- HMAC-SHA-256 (64 caractères hexadécimaux) permet de rechercher un client et de
-- garantir l'unicité sans jamais déchiffrer (ADR-006).
-- Pourquoi pas d'attribut « Adresse » : il doublonnait ses composantes.
-- -----------------------------------------------------------------------------
CREATE TABLE client (
    id_client                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    numero_national_chiffre   BYTEA        NOT NULL,
    numero_national_empreinte CHAR(64)     NOT NULL UNIQUE,
    nom                       VARCHAR(100) NOT NULL,
    prenom                    VARCHAR(100) NOT NULL,
    rue                       VARCHAR(150) NOT NULL,
    numero                    VARCHAR(10)  NOT NULL,
    code_postal               VARCHAR(10)  NOT NULL,
    commune                   VARCHAR(100) NOT NULL,
    adresse_mail              VARCHAR(254) NOT NULL UNIQUE,
    date_creation             TIMESTAMPTZ  NOT NULL DEFAULT now(),
    -- Pourquoi : refuser une empreinte mal formée évite d'enregistrer par erreur le
    -- numéro national en clair dans cette colonne.
    CONSTRAINT client_empreinte_format CHECK (numero_national_empreinte ~ '^[0-9a-f]{64}$'),
    -- Pourquoi en minuscules : l'unicité de l'e-mail doit ignorer la casse
    -- (Alice@x.be et alice@x.be sont la même boîte) ; l'application normalise.
    CONSTRAINT client_mail_normalise CHECK (adresse_mail = lower(adresse_mail) AND adresse_mail LIKE '_%@_%')
);


-- -----------------------------------------------------------------------------
-- Livre
-- Pourquoi pas de colonne Auteur_1_n_ : elle doublonnait la relation Ecrit.
-- Pourquoi « retire » : un livre déjà emprunté ne peut pas être supprimé sans
-- perdre l'historique ; il est retiré logiquement et n'est plus empruntable.
-- -----------------------------------------------------------------------------
CREATE TABLE livre (
    isbn         VARCHAR(13)  PRIMARY KEY,
    titre        VARCHAR(255) NOT NULL,
    retire       BOOLEAN      NOT NULL DEFAULT false,
    id_categorie SMALLINT     NOT NULL REFERENCES categorie (id_categorie) ON DELETE RESTRICT,
    -- Pourquoi : l'ISBN est stocké normalisé (sans tirets) en ISBN-10 ou ISBN-13.
    -- La clé de contrôle est vérifiée par l'application (jalon 4) ; ici on garantit
    -- au moins la forme, pour que la clé primaire reste comparable.
    CONSTRAINT livre_isbn_format CHECK (isbn ~ '^([0-9]{9}[0-9X]|[0-9]{13})$'),
    CONSTRAINT livre_titre_non_vide CHECK (btrim(titre) <> '')
);
-- Pourquoi : PostgreSQL n'indexe pas automatiquement les clés étrangères ; le
-- filtre par catégorie du catalogue et la vérification ON DELETE en ont besoin.
CREATE INDEX livre_id_categorie_idx ON livre (id_categorie);


-- -----------------------------------------------------------------------------
-- Auteur et Ecrit (relation n-n entre livres et auteurs)
-- -----------------------------------------------------------------------------
CREATE TABLE auteur (
    id_auteur UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nom       VARCHAR(100) NOT NULL,
    prenom    VARCHAR(100) NOT NULL,
    CONSTRAINT auteur_nom_non_vide CHECK (btrim(nom) <> '')
);

CREATE TABLE ecrit (
    -- Pourquoi CASCADE : un lien d'écriture n'a pas de sens sans son livre ou son
    -- auteur ; le supprimer avec eux évite des liens orphelins.
    isbn      VARCHAR(13) NOT NULL REFERENCES livre (isbn) ON DELETE CASCADE,
    id_auteur UUID        NOT NULL REFERENCES auteur (id_auteur) ON DELETE CASCADE,
    PRIMARY KEY (isbn, id_auteur)
);
-- Pourquoi : la clé primaire commence par isbn ; cet index sert la recherche
-- « livres d'un auteur ».
CREATE INDEX ecrit_id_auteur_idx ON ecrit (id_auteur);


-- -----------------------------------------------------------------------------
-- Exemplaire (relation « Exemplaires » du MLD)
-- Pourquoi une clé UUID : Numero_exemplaire seul ne distingue pas les copies de
-- livres différents (chaque titre a son exemplaire n° 1). Le couple
-- (isbn, numero_exemplaire) reste unique, comme le prévoit le MLD.
-- -----------------------------------------------------------------------------
CREATE TABLE exemplaire (
    id_exemplaire     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    numero_exemplaire INTEGER      NOT NULL,
    maison_edition    VARCHAR(100) NOT NULL,
    -- Pourquoi CASCADE : supprimer physiquement un livre (possible seulement s'il
    -- n'a jamais été emprunté) supprime ses copies. Si une copie a un emprunt,
    -- la clé de concerne (RESTRICT) bloque la suppression : le livre est alors
    -- retiré logiquement (réponse 409 du contrat d'API).
    isbn              VARCHAR(13)  NOT NULL REFERENCES livre (isbn) ON DELETE CASCADE,
    CONSTRAINT exemplaire_numero_positif CHECK (numero_exemplaire > 0),
    CONSTRAINT exemplaire_numero_unique_par_livre UNIQUE (isbn, numero_exemplaire)
);


-- -----------------------------------------------------------------------------
-- Emprunt
-- Pourquoi une clé UUID en plus de Numero_Emprunt : l'API expose l'identifiant
-- d'un emprunt ; il doit être non prédictible (A01). Le numéro lisible du MLD
-- est conservé pour l'usage humain (guichet, papier) et généré par une séquence,
-- afin qu'il soit unique même si deux emprunts sont créés simultanément.
-- -----------------------------------------------------------------------------
CREATE SEQUENCE emprunt_numero_seq;

CREATE TABLE emprunt (
    id_emprunt     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    numero_emprunt VARCHAR(50) NOT NULL UNIQUE
                   DEFAULT 'EMP-' || lpad(nextval('emprunt_numero_seq')::text, 8, '0'),
    date_emprunt   DATE        NOT NULL DEFAULT current_date,
    -- Pourquoi RESTRICT : l'historique des emprunts ne doit pas disparaître en
    -- silence avec un client ; sa suppression suit la politique d'anonymisation
    -- d'ADR-006, traitée explicitement.
    id_client      UUID        NOT NULL REFERENCES client (id_client) ON DELETE RESTRICT
);
-- Pourquoi : la séquence appartient à la colonne ; elle est supprimée avec elle.
ALTER SEQUENCE emprunt_numero_seq OWNED BY emprunt.numero_emprunt;
-- Pourquoi : « mes emprunts » (F5) filtre toujours sur le client.
CREATE INDEX emprunt_id_client_idx ON emprunt (id_client);


-- -----------------------------------------------------------------------------
-- Concerne (emprunt ↔ exemplaire, porte la date de retour)
-- -----------------------------------------------------------------------------
CREATE TABLE concerne (
    -- Pourquoi CASCADE côté emprunt : les lignes d'un emprunt n'existent pas sans
    -- lui. RESTRICT côté exemplaire : une copie ayant un historique de prêt ne
    -- peut pas être supprimée.
    id_emprunt    UUID NOT NULL REFERENCES emprunt (id_emprunt) ON DELETE CASCADE,
    id_exemplaire UUID NOT NULL REFERENCES exemplaire (id_exemplaire) ON DELETE RESTRICT,
    date_retour   DATE NULL,
    PRIMARY KEY (id_emprunt, id_exemplaire)
);
-- Règle de disponibilité centrale : au plus UN emprunt en cours (date_retour
-- absente) par exemplaire. Pourquoi un index unique partiel : il tranche même
-- quand deux bibliothécaires prêtent la même copie au même instant ; la seconde
-- insertion échoue (unique_violation), ce que l'API traduira en 409.
CREATE UNIQUE INDEX concerne_un_pret_en_cours_par_exemplaire
    ON concerne (id_exemplaire)
    WHERE date_retour IS NULL;
-- Pourquoi : l'historique d'une copie (et la vérification RESTRICT) recherche
-- par exemplaire, y compris pour les prêts clôturés.
CREATE INDEX concerne_id_exemplaire_idx ON concerne (id_exemplaire);


-- Contrôles qui portent sur plusieurs tables : une contrainte CHECK ne peut lire
-- qu'une ligne, d'où des déclencheurs. Ils lèvent check_violation (SQLSTATE 23514)
-- pour que l'API puisse distinguer ces refus d'une erreur technique.
-- Pourquoi « SET search_path » : la fonction ne doit pas pouvoir être détournée
-- par un objet homonyme créé dans un autre schéma.

-- Pourquoi : un retour antérieur à l'emprunt fausserait l'historique et la
-- disponibilité (critère F5 : réponse 400). Un livre retiré ne doit plus sortir.
CREATE FUNCTION concerne_verifier() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_date_emprunt DATE;
    v_retire       BOOLEAN;
BEGIN
    SELECT e.date_emprunt INTO v_date_emprunt
      FROM emprunt e
     WHERE e.id_emprunt = NEW.id_emprunt;

    IF NEW.date_retour IS NOT NULL AND NEW.date_retour < v_date_emprunt THEN
        RAISE EXCEPTION 'La date de retour (%) précède la date d''emprunt (%).',
                        NEW.date_retour, v_date_emprunt
              USING ERRCODE = 'check_violation',
                    CONSTRAINT = 'concerne_retour_apres_emprunt';
    END IF;

    -- Vérifié uniquement à l'ouverture d'un prêt : retirer un livre ne doit pas
    -- empêcher d'enregistrer le retour des copies encore dehors.
    IF TG_OP = 'INSERT' THEN
        SELECT l.retire INTO v_retire
          FROM exemplaire x
          JOIN livre l ON l.isbn = x.isbn
         WHERE x.id_exemplaire = NEW.id_exemplaire;

        IF v_retire THEN
            RAISE EXCEPTION 'Le livre de cet exemplaire est retiré du catalogue.'
                  USING ERRCODE = 'check_violation',
                        CONSTRAINT = 'concerne_livre_non_retire';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER concerne_verifier_trg
    BEFORE INSERT OR UPDATE OF date_retour, id_emprunt, id_exemplaire ON concerne
    FOR EACH ROW EXECUTE FUNCTION concerne_verifier();

-- Pourquoi : la même règle doit tenir si l'on corrige après coup la date
-- d'emprunt ; sinon un retour déjà saisi deviendrait antérieur à l'emprunt.
CREATE FUNCTION emprunt_verifier_date() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF EXISTS (SELECT 1
                 FROM concerne c
                WHERE c.id_emprunt = NEW.id_emprunt
                  AND c.date_retour < NEW.date_emprunt) THEN
        RAISE EXCEPTION 'Un retour enregistré précède la nouvelle date d''emprunt (%).',
                        NEW.date_emprunt
              USING ERRCODE = 'check_violation',
                    CONSTRAINT = 'concerne_retour_apres_emprunt';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER emprunt_verifier_date_trg
    BEFORE UPDATE OF date_emprunt ON emprunt
    FOR EACH ROW EXECUTE FUNCTION emprunt_verifier_date();


-- -----------------------------------------------------------------------------
-- Compte (ADR-004) — absent du MLD fourni, nécessaire à l'authentification (A07)
-- -----------------------------------------------------------------------------
CREATE TABLE compte (
    id_compte          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email              VARCHAR(254) NOT NULL UNIQUE,
    -- Hash Argon2id uniquement (format PHC) : jamais de mot de passe en clair.
    mot_de_passe_hash  VARCHAR(255) NOT NULL,
    role               VARCHAR(20)  NOT NULL,
    actif              BOOLEAN      NOT NULL DEFAULT true,
    -- Pourquoi UNIQUE : un client n'a qu'un compte ; sinon deux comptes
    -- partageraient (et contourneraient) le même quota de recommandations.
    id_client          UUID NULL UNIQUE REFERENCES client (id_client) ON DELETE RESTRICT,
    date_creation      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    derniere_connexion TIMESTAMPTZ  NULL,
    CONSTRAINT compte_role_valide CHECK (role IN ('client', 'bibliothecaire')),
    -- Pourquoi : un compte client doit pointer vers sa fiche (contrôle de
    -- propriété des emprunts), un compte bibliothécaire ne doit pas, pour qu'il ne
    -- puisse jamais être confondu avec un client.
    CONSTRAINT compte_role_coherent CHECK ((role = 'client') = (id_client IS NOT NULL)),
    CONSTRAINT compte_email_normalise CHECK (email = lower(email) AND email LIKE '_%@_%')
);


-- -----------------------------------------------------------------------------
-- Suggestions (ADR-003) — une ligne par demande de recommandation
-- Pourquoi id entier : imposé par le MLD (id_suggestion INT) ; il n'est exposé
-- qu'au propriétaire via /api/me/recommendations, qui filtre sur la session.
-- -----------------------------------------------------------------------------
CREATE TABLE suggestions (
    id_suggestion             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    date_heure                TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Numéro de la demande dans la fenêtre glissante de 24 h. Pourquoi la borne
    -- 1..3 en base : même si le service de quota avait un défaut, une 4e demande
    -- dans la fenêtre ne pourrait pas être enregistrée avec un numéro valide.
    nombre_demande_suggestion SMALLINT    NOT NULL,
    id_client                 UUID        NOT NULL REFERENCES client (id_client) ON DELETE RESTRICT,
    CONSTRAINT suggestions_nombre_demande_borne CHECK (nombre_demande_suggestion BETWEEN 1 AND 3)
);
-- Pourquoi : le calcul du quota compte les demandes d'un client depuis 24 h ;
-- cet index le rend direct au lieu de parcourir toute la table.
CREATE INDEX suggestions_client_date_idx ON suggestions (id_client, date_heure);


-- -----------------------------------------------------------------------------
-- Associer (suggestion ↔ livres proposés)
-- -----------------------------------------------------------------------------
CREATE TABLE associer (
    -- Pourquoi CASCADE : la purge des suggestions de plus de 12 mois (ADR-006)
    -- emporte leurs liens. RESTRICT côté livre : un livre déjà recommandé est
    -- retiré logiquement plutôt que supprimé, pour garder l'historique lisible.
    id_suggestion INTEGER     NOT NULL REFERENCES suggestions (id_suggestion) ON DELETE CASCADE,
    isbn          VARCHAR(13) NOT NULL REFERENCES livre (isbn) ON DELETE RESTRICT,
    PRIMARY KEY (id_suggestion, isbn)
);
CREATE INDEX associer_isbn_idx ON associer (isbn);


-- -----------------------------------------------------------------------------
-- Session — table technique de connect-pg-simple (ADR-004)
-- Pourquoi en base : une session serveur se révoque immédiatement (déconnexion,
-- compte désactivé), contrairement à un jeton stocké dans le navigateur.
-- Structure imposée par connect-pg-simple (sid, sess, expire).
-- -----------------------------------------------------------------------------
CREATE TABLE session (
    sid    VARCHAR     NOT NULL PRIMARY KEY,
    sess   JSON        NOT NULL,
    expire TIMESTAMPTZ NOT NULL
);
-- Pourquoi : la purge périodique des sessions expirées filtre sur cette colonne.
CREATE INDEX session_expire_idx ON session (expire);


-- -----------------------------------------------------------------------------
-- Vues de disponibilité
-- Pourquoi des vues : la règle « une copie est disponible si son livre n'est pas
-- retiré et qu'elle n'a aucun prêt en cours » est écrite une seule fois, ici,
-- au lieu d'être recopiée (et de diverger) dans chaque requête du catalogue et
-- des emprunts.
-- -----------------------------------------------------------------------------
CREATE VIEW exemplaire_disponibilite AS
SELECT x.id_exemplaire,
       x.isbn,
       x.numero_exemplaire,
       x.maison_edition,
       (NOT l.retire
        AND NOT EXISTS (SELECT 1
                          FROM concerne c
                         WHERE c.id_exemplaire = x.id_exemplaire
                           AND c.date_retour IS NULL)) AS disponible
  FROM exemplaire x
  JOIN livre l ON l.isbn = x.isbn;

-- Pourquoi LEFT JOIN : un livre sans aucun exemplaire doit apparaître avec 0
-- copie disponible, et non disparaître du catalogue.
CREATE VIEW livre_disponibilite AS
SELECT l.isbn,
       count(d.id_exemplaire)                       AS exemplaires_total,
       count(d.id_exemplaire) FILTER (WHERE d.disponible) AS exemplaires_disponibles
  FROM livre l
  LEFT JOIN exemplaire_disponibilite d ON d.isbn = l.isbn
 GROUP BY l.isbn;
