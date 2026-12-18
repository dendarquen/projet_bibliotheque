-- =============================================================================
-- Migration 006 — Listes de souhaits des clients (demande du 2026-12-18)
--
-- Comment : une table liste_souhaits (une ligne par liste VALIDÉE par un
-- client, datée par la base) et une table souhaite (les livres de la liste,
-- dans l'ordre choisi par le client).
-- Pourquoi plusieurs listes par client : chaque validation crée une nouvelle
-- liste datée ; les précédentes restent consultables (décision du 2026-12-18).
-- Pourquoi la date et l'heure posées par la base (DEFAULT now()) : une seule
-- horloge pour toutes les instances de l'API, impossible à fausser depuis le
-- navigateur ; c'est elle qui ordonne les listes de tous les clients.
-- Écart au MLD validé : deux relations ajoutées (voir docs/data-model.md).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Liste_Souhaits
-- Pourquoi une clé UUID : l'identifiant est exposé par l'API ; il doit être non
-- prédictible (A01), comme ceux des clients et des emprunts.
-- Pourquoi RESTRICT vers client : les listes suivent la politique de
-- conservation (purge à 12 mois, ADR-006), traitée explicitement, et ne
-- disparaissent pas en silence avec une fiche.
-- -----------------------------------------------------------------------------
CREATE TABLE liste_souhaits (
    id_liste   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    date_heure TIMESTAMPTZ NOT NULL DEFAULT now(),
    id_client  UUID        NOT NULL REFERENCES client (id_client) ON DELETE RESTRICT
);
-- Pourquoi : la page du bibliothécaire trie TOUTES les listes par date et heure.
CREATE INDEX liste_souhaits_date_idx ON liste_souhaits (date_heure);
-- Pourquoi : l'historique d'un client et la limite de 5 listes sur 24 heures
-- filtrent sur le client puis la date.
CREATE INDEX liste_souhaits_client_date_idx ON liste_souhaits (id_client, date_heure);


-- -----------------------------------------------------------------------------
-- Souhaite (liste ↔ livres souhaités)
-- -----------------------------------------------------------------------------
CREATE TABLE souhaite (
    -- Pourquoi CASCADE : les lignes d'une liste n'existent pas sans elle (la
    -- purge emporte ses livres). RESTRICT côté livre : un livre déjà souhaité
    -- est retiré logiquement plutôt que supprimé, pour garder les listes lisibles.
    id_liste UUID        NOT NULL REFERENCES liste_souhaits (id_liste) ON DELETE CASCADE,
    isbn     VARCHAR(13) NOT NULL REFERENCES livre (isbn) ON DELETE RESTRICT,
    -- Position du livre dans la liste (1 = le plus souhaité).
    rang     SMALLINT    NOT NULL,
    PRIMARY KEY (id_liste, isbn),
    -- Pourquoi en base : même si l'application avait un défaut, une liste ne
    -- pourrait pas dépasser 10 livres ni avoir deux livres au même rang.
    CONSTRAINT souhaite_rang_borne CHECK (rang BETWEEN 1 AND 10),
    CONSTRAINT souhaite_rang_unique UNIQUE (id_liste, rang)
);
-- Pourquoi : la vérification RESTRICT à la suppression d'un livre cherche par ISBN.
CREATE INDEX souhaite_isbn_idx ON souhaite (isbn);
