-- =============================================================================
-- Migration 010 — Périodes d'emprunt d'un exemplaire sans chevauchement
-- (demande du 2026-12-23)
--
-- Règle : un exemplaire emprunté sur une période ne peut pas être emprunté sur
-- une période qui englobe ou recouvre la précédente. L'index unique partiel de
-- la migration 001 n'interdisait que DEUX PRÊTS EN COURS ; un prêt antidaté
-- (date d'emprunt dans le passé) pouvait encore recouvrir un prêt déjà rendu.
--
-- Comment : la période d'une ligne Concerne va de la date d'emprunt (table
-- emprunt) à la date de retour (NULL = en cours, donc sans fin). Deux périodes
-- [d1, f1] et [d2, f2] se recouvrent si d1 < f2 ET d2 < f1.
-- Pourquoi des inégalités strictes : un exemplaire rendu un jour peut être
-- reprêté le même jour (la date n'a pas d'heure).
-- Pourquoi un déclencheur et non une contrainte d'exclusion : les deux dates
-- vivent dans deux tables (emprunt, concerne) ; une contrainte n'en lit qu'une.
-- Pourquoi un verrou consultatif par exemplaire : deux transactions
-- simultanées sur la même copie passent l'une après l'autre ; la seconde voit
-- la ligne validée par la première (READ COMMITTED : nouvelle photographie à
-- chaque requête) au lieu de valider deux périodes qui se recouvrent.
-- =============================================================================

-- Vrai si la période [p_debut, p_fin] (p_fin NULL = en cours) de l'exemplaire
-- recouvre une AUTRE ligne de cet exemplaire (p_emprunt exclu : la ligne
-- elle-même, lors d'une mise à jour).
CREATE FUNCTION concerne_periode_chevauche(p_exemplaire UUID, p_emprunt UUID, p_debut DATE, p_fin DATE)
RETURNS BOOLEAN
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('concerne:' || p_exemplaire::text, 0));
    RETURN EXISTS (
        SELECT 1
          FROM concerne c
          JOIN emprunt e ON e.id_emprunt = c.id_emprunt
         WHERE c.id_exemplaire = p_exemplaire
           AND c.id_emprunt <> p_emprunt
           -- Deux prêts EN COURS : laissés à l'index unique de la migration 001,
           -- dont l'erreur (unique_violation) est traduite en « déjà emprunté ».
           AND NOT (p_fin IS NULL AND c.date_retour IS NULL)
           AND (c.date_retour IS NULL OR p_debut < c.date_retour)
           AND (p_fin IS NULL OR e.date_emprunt < p_fin));
END;
$$;

-- Ligne Concerne créée ou modifiée (prêt, retour).
CREATE FUNCTION concerne_verifier_periode() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_date_emprunt DATE;
BEGIN
    SELECT e.date_emprunt INTO v_date_emprunt FROM emprunt e WHERE e.id_emprunt = NEW.id_emprunt;

    IF concerne_periode_chevauche(NEW.id_exemplaire, NEW.id_emprunt, v_date_emprunt, NEW.date_retour) THEN
        RAISE EXCEPTION 'La période d''emprunt de cet exemplaire (à partir du %) recouvre un autre emprunt.',
                        v_date_emprunt
              USING ERRCODE = 'check_violation',
                    CONSTRAINT = 'concerne_periodes_disjointes';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER concerne_verifier_periode_trg
    BEFORE INSERT OR UPDATE OF date_retour, id_emprunt, id_exemplaire ON concerne
    FOR EACH ROW EXECUTE FUNCTION concerne_verifier_periode();

-- Date d'emprunt corrigée après coup : chaque exemplaire de l'emprunt doit
-- garder une période disjointe des autres prêts de cette copie.
CREATE FUNCTION emprunt_verifier_periode() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    IF EXISTS (SELECT 1
                 FROM concerne c
                WHERE c.id_emprunt = NEW.id_emprunt
                  AND concerne_periode_chevauche(c.id_exemplaire, NEW.id_emprunt, NEW.date_emprunt, c.date_retour)) THEN
        RAISE EXCEPTION 'La nouvelle date d''emprunt (%) fait recouvrir un autre emprunt d''un exemplaire.',
                        NEW.date_emprunt
              USING ERRCODE = 'check_violation',
                    CONSTRAINT = 'concerne_periodes_disjointes';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER emprunt_verifier_periode_trg
    BEFORE UPDATE OF date_emprunt ON emprunt
    FOR EACH ROW EXECUTE FUNCTION emprunt_verifier_periode();
