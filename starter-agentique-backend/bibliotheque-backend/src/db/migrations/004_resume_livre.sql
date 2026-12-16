-- =============================================================================
-- Migration 004 — Résumé facultatif d'un livre (demande du 2026-12-16)
--
-- Comment : une colonne resume, NULL quand le livre n'a pas de résumé.
-- Pourquoi NULL plutôt qu'une chaîne vide : « pas de résumé » a une seule
-- écriture ; la contrainte refuse un texte vide ou fait d'espaces, qui
-- s'afficherait comme une rubrique « Résumé » blanche.
-- Pourquoi 1000 caractères : un résumé de quelques phrases tient largement ;
-- la borne empêche de stocker un texte démesuré (même borne que l'API).
-- Écart au MLD validé : attribut ajouté à LIVRE (voir docs/data-model.md).
-- =============================================================================

ALTER TABLE livre
    ADD COLUMN resume VARCHAR(1000) NULL,
    ADD CONSTRAINT livre_resume_non_vide CHECK (resume IS NULL OR btrim(resume) <> '');
