-- =============================================================================
-- Migration 009 — Double authentification (TOTP) du bibliothécaire
-- (audit OWASP du 2026-12-21, contrôle 7.2 ; décisions de l'humain du
-- 2026-12-21 : sans dépendance, codes de secours en cas de téléphone perdu)
--
-- Comment :
--   - totp_secret_chiffre : clé secrète partagée avec l'application
--     d'authentification du téléphone, CHIFFRÉE (AES-256-GCM, clé dérivée de
--     DATA_ENCRYPTION_KEY) ; NULL tant qu'aucune activation n'a commencé.
--   - totp_actif : faux pendant l'activation (clé remise mais pas encore
--     confirmée par un premier code), vrai ensuite.
--   - totp_dernier_pas : numéro de la dernière période de 30 s acceptée.
--     Pourquoi : un code intercepté (regard par-dessus l'épaule, logiciel
--     espion) ne peut pas resservir, même dans sa période de validité.
--   - code_secours : codes à usage unique pour se connecter sans téléphone.
--     Seule leur empreinte HMAC est stockée (clé hors de la base) : une copie
--     de la base ne permet pas de les retrouver.
-- Pourquoi réservé au bibliothécaire (contraintes) : c'est le compte à
-- privilèges (fiches de tous les clients) visé par le contrôle 7.2.
-- Écart au MLD validé : attributs de COMPTE et table CODE_SECOURS (voir
-- docs/data-model.md).
-- =============================================================================

ALTER TABLE compte
    ADD COLUMN totp_secret_chiffre BYTEA   NULL,
    ADD COLUMN totp_actif          BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN totp_dernier_pas    BIGINT  NULL,
    ADD CONSTRAINT compte_totp_bibliothecaire CHECK (totp_secret_chiffre IS NULL OR role = 'bibliothecaire'),
    ADD CONSTRAINT compte_totp_actif_avec_cle CHECK (NOT totp_actif OR totp_secret_chiffre IS NOT NULL);

CREATE TABLE code_secours (
    id_code_secours  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Pourquoi CASCADE : les codes n'ont aucun sens sans leur compte.
    id_compte        UUID        NOT NULL REFERENCES compte (id_compte) ON DELETE CASCADE,
    -- Empreinte HMAC-SHA-256 (64 caractères hexadécimaux), jamais le code.
    code_empreinte   CHAR(64)    NOT NULL,
    date_creation    TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- NULL = encore utilisable ; une date = déjà utilisé (usage unique).
    date_utilisation TIMESTAMPTZ NULL,
    CONSTRAINT code_secours_unique UNIQUE (id_compte, code_empreinte)
);
