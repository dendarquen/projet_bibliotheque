-- =============================================================================
-- Migration 005 — Style d'écriture facultatif d'un auteur (demande du 2026-12-16)
--
-- Comment : une colonne style_ecriture, NULL quand l'auteur n'a pas de
-- description. Même règle que le résumé des livres (migration 004) :
-- Pourquoi NULL plutôt qu'une chaîne vide : « pas de description » a une seule
-- écriture ; la contrainte refuse un texte vide ou fait d'espaces, qui
-- s'afficherait comme une rubrique blanche sur la fiche de l'auteur.
-- Pourquoi 500 caractères : quelques phrases suffisent ; la borne empêche de
-- stocker un texte démesuré (même borne que l'API).
-- Écart au MLD validé : attribut ajouté à AUTEUR (voir docs/data-model.md).
-- =============================================================================

ALTER TABLE auteur
    ADD COLUMN style_ecriture VARCHAR(500) NULL,
    ADD CONSTRAINT auteur_style_non_vide CHECK (style_ecriture IS NULL OR btrim(style_ecriture) <> '');
