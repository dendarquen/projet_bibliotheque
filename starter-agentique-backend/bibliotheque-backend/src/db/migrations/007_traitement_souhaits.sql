-- =============================================================================
-- Migration 007 — Traitement des listes de souhaits et réservations
-- (demande du 2026-12-18)
--
-- Règles décidées par l'humain le 2026-12-18 :
--   - le bibliothécaire « acte » les listes dans leur ordre d'arrivée (premier
--     arrivé, premier servi) ; acter traite la liste ENTIÈRE d'un coup ;
--   - pour chaque livre, dans l'ordre de préférence du client : s'il reste un
--     exemplaire libre, il est RÉSERVÉ pour ce client ; sinon le livre est
--     « non honoré ». Un exemplaire réservé n'est plus disponible pour
--     personne d'autre : une liste suivante ne peut donc plus l'obtenir ;
--   - une réservation dure 7 jours ; elle se termine plus tôt si le client
--     emprunte l'exemplaire ou si le bibliothécaire l'annule.
-- Écart au MLD validé : une table et trois colonnes ajoutées (docs/data-model.md).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- Liste_Souhaits : date à laquelle la liste a été actée, et par quel compte.
-- Pourquoi garder le compte : savoir qui a traité une liste (traçabilité, A09).
-- -----------------------------------------------------------------------------
ALTER TABLE liste_souhaits
    ADD COLUMN date_traitement      TIMESTAMPTZ NULL,
    ADD COLUMN id_compte_traitement UUID        NULL REFERENCES compte (id_compte) ON DELETE RESTRICT,
    -- Pourquoi : une liste est soit en attente (les deux vides), soit actée
    -- (les deux renseignés) ; jamais un état à moitié écrit.
    ADD CONSTRAINT liste_traitement_coherent
        CHECK ((date_traitement IS NULL) = (id_compte_traitement IS NULL));
-- Pourquoi un index partiel : la file d'attente (listes non actées, de la plus
-- ancienne à la plus récente) est lue à chaque traitement.
CREATE INDEX liste_souhaits_en_attente_idx
    ON liste_souhaits (date_heure, id_liste)
    WHERE date_traitement IS NULL;


-- -----------------------------------------------------------------------------
-- Souhaite : résultat du traitement pour chaque livre de la liste.
-- NULL tant que la liste n'est pas actée.
-- -----------------------------------------------------------------------------
ALTER TABLE souhaite
    ADD COLUMN resultat VARCHAR(12) NULL,
    ADD CONSTRAINT souhaite_resultat_valide CHECK (resultat IN ('reserve', 'non_honore'));


-- -----------------------------------------------------------------------------
-- Reservation : un exemplaire mis de côté pour un client, issu d'une ligne de
-- liste de souhaits.
-- Pourquoi une clé UUID : identifiant exposé (annulation), non prédictible (A01).
-- Pourquoi date_expiration écrite à la création : la durée (7 jours) est
-- figée au moment de la réservation ; la changer plus tard ne modifie pas les
-- réservations déjà promises.
-- Une réservation est « en cours » si date_fin est vide ET date_expiration
-- n'est pas dépassée : l'expiration ne demande donc aucune tâche planifiée.
-- -----------------------------------------------------------------------------
CREATE TABLE reservation (
    id_reservation   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Pourquoi RESTRICT : un exemplaire qui a été réservé garde son historique ;
    -- l'API refuse sa suppression (409), comme pour un exemplaire emprunté.
    id_exemplaire    UUID        NOT NULL REFERENCES exemplaire (id_exemplaire) ON DELETE RESTRICT,
    id_client        UUID        NOT NULL REFERENCES client (id_client) ON DELETE RESTRICT,
    id_liste         UUID        NOT NULL,
    isbn             VARCHAR(13) NOT NULL,
    date_reservation TIMESTAMPTZ NOT NULL DEFAULT now(),
    date_expiration  TIMESTAMPTZ NOT NULL DEFAULT now() + interval '7 days',
    date_fin         TIMESTAMPTZ NULL,
    motif_fin        VARCHAR(10) NULL,
    -- Pourquoi CASCADE : la purge d'une liste de souhaits (12 mois) emporte
    -- ses lignes et les réservations qui en sont issues.
    FOREIGN KEY (id_liste, isbn) REFERENCES souhaite (id_liste, isbn) ON DELETE CASCADE,
    -- Une ligne de liste donne au plus une réservation.
    CONSTRAINT reservation_une_par_souhait UNIQUE (id_liste, isbn),
    CONSTRAINT reservation_motif_valide CHECK (motif_fin IN ('emprunte', 'annule', 'expire')),
    CONSTRAINT reservation_fin_coherente CHECK ((date_fin IS NULL) = (motif_fin IS NULL)),
    CONSTRAINT reservation_expiration_apres CHECK (date_expiration > date_reservation)
);
-- Règle centrale : au plus UNE réservation non terminée par exemplaire.
-- Pourquoi un index unique partiel : il tranche même si deux traitements
-- visaient la même copie au même instant. Une réservation expirée doit donc
-- être close (motif « expire ») avant qu'une nouvelle prenne la copie ; le
-- traitement des listes le fait d'abord.
CREATE UNIQUE INDEX reservation_une_en_cours_par_exemplaire
    ON reservation (id_exemplaire)
    WHERE date_fin IS NULL;
-- Pourquoi : les réservations d'un client (affichage, prêt au guichet).
CREATE INDEX reservation_client_idx ON reservation (id_client);


-- -----------------------------------------------------------------------------
-- Disponibilité : un exemplaire réservé (réservation en cours) n'est plus
-- disponible. Pourquoi modifier la vue plutôt que chaque requête : catalogue,
-- composition d'une liste, recommandations et traitement lisent tous la même
-- règle, écrite une seule fois (migration 001).
-- Colonnes ajoutées EN FIN de vue (exigence de CREATE OR REPLACE VIEW) :
-- reserve, et le client pour qui la copie est réservée.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW exemplaire_disponibilite AS
SELECT x.id_exemplaire,
       x.isbn,
       x.numero_exemplaire,
       x.maison_edition,
       (NOT l.retire
        AND NOT EXISTS (SELECT 1
                          FROM concerne c
                         WHERE c.id_exemplaire = x.id_exemplaire
                           AND c.date_retour IS NULL)
        AND r.id_reservation IS NULL) AS disponible,
       (r.id_reservation IS NOT NULL) AS reserve,
       r.id_client AS id_client_reservation
  FROM exemplaire x
  JOIN livre l ON l.isbn = x.isbn
  LEFT JOIN reservation r
         ON r.id_exemplaire = x.id_exemplaire
        AND r.date_fin IS NULL
        AND r.date_expiration > now();


-- -----------------------------------------------------------------------------
-- Garde-fous en base (dernière ligne de défense, même si l'API avait un défaut).
-- Pourquoi des déclencheurs : la règle porte sur plusieurs tables. Ils lèvent
-- check_violation (23514) pour que l'API réponde 409 et non 500.
-- Pourquoi chaque contrôle est une requête à part : en lecture validée (READ
-- COMMITTED), chaque requête voit les données validées les plus récentes,
-- y compris un prêt validé par une autre transaction un instant plus tôt.
-- -----------------------------------------------------------------------------

-- Une réservation ne vise qu'un exemplaire réellement libre : livre non
-- retiré, aucun prêt en cours.
CREATE FUNCTION reservation_verifier() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM exemplaire x JOIN livre l ON l.isbn = x.isbn
                WHERE x.id_exemplaire = NEW.id_exemplaire AND l.retire) THEN
        RAISE EXCEPTION 'Le livre de cet exemplaire est retiré du catalogue.'
              USING ERRCODE = 'check_violation', CONSTRAINT = 'reservation_livre_non_retire';
    END IF;
    IF EXISTS (SELECT 1 FROM concerne c
                WHERE c.id_exemplaire = NEW.id_exemplaire AND c.date_retour IS NULL) THEN
        RAISE EXCEPTION 'Cet exemplaire est déjà emprunté.'
              USING ERRCODE = 'check_violation', CONSTRAINT = 'reservation_exemplaire_libre';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER reservation_verifier_trg
    BEFORE INSERT ON reservation
    FOR EACH ROW EXECUTE FUNCTION reservation_verifier();

-- Un exemplaire réservé ne peut être prêté qu'au client pour qui il est réservé.
CREATE FUNCTION concerne_verifier_reservation() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF EXISTS (SELECT 1
                 FROM reservation r
                 JOIN emprunt e ON e.id_emprunt = NEW.id_emprunt
                WHERE r.id_exemplaire = NEW.id_exemplaire
                  AND r.date_fin IS NULL
                  AND r.date_expiration > now()
                  AND r.id_client <> e.id_client) THEN
        RAISE EXCEPTION 'Cet exemplaire est réservé pour un autre client.'
              USING ERRCODE = 'check_violation', CONSTRAINT = 'concerne_exemplaire_reserve';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER concerne_verifier_reservation_trg
    BEFORE INSERT ON concerne
    FOR EACH ROW EXECUTE FUNCTION concerne_verifier_reservation();
