-- =============================================================================
-- Migration 008 — Mot de passe provisoire et changement de mot de passe
-- (audit OWASP du 2026-12-21, contrôle 7.4 ; décisions de l'humain du
-- 2026-12-21 : réinitialisation au guichet, provisoire valable 7 jours)
--
-- Comment :
--   - mot_de_passe_provisoire_expire : NULL = mot de passe choisi par
--     l'utilisateur ; une date = le mot de passe actuel est PROVISOIRE (remis
--     par le bibliothécaire), utilisable jusqu'à cette date, et doit être
--     changé avant toute autre action.
--   - version_mot_de_passe : augmente à chaque changement ou réinitialisation.
--     La session retient la version connue à la connexion ; une session plus
--     ancienne est refusée.
-- Pourquoi une seule colonne pour « provisoire » et « expiration » : les deux
-- informations vont toujours ensemble ; une seule écriture possible.
-- Pourquoi un numéro de version plutôt qu'une date de changement : comparer
-- deux nombres ne dépend pas de l'horloge du serveur d'application (qui peut
-- différer de celle de la base) ; et cela fonctionne quel que soit le magasin
-- de sessions.
-- Comptes existants : NULL (non provisoires) — on ne peut pas savoir, après
-- coup, quels mots de passe remis au guichet n'ont jamais été changés.
-- Écart au MLD validé : attributs ajoutés à COMPTE (voir docs/data-model.md).
-- =============================================================================

ALTER TABLE compte
    ADD COLUMN mot_de_passe_provisoire_expire TIMESTAMPTZ NULL,
    ADD COLUMN version_mot_de_passe INTEGER NOT NULL DEFAULT 1,
    ADD CONSTRAINT compte_version_mot_de_passe_positive CHECK (version_mot_de_passe >= 1),
    -- Pourquoi : seul un client reçoit un mot de passe du guichet ; le compte
    -- bibliothécaire est créé par l'administrateur du serveur.
    ADD CONSTRAINT compte_provisoire_client CHECK (mot_de_passe_provisoire_expire IS NULL OR role = 'client');
