-- =============================================================================
-- Migration 003 — Limitation des échecs de connexion PAR COMPTE
-- (règle A07, cas d'abus AB9 ; décision du 2026-12-15 : compteur en base)
--
-- Comment : deux colonnes techniques dans compte. Chaque échec incrémente
-- echecs_connexion ; au-delà du seuil (src/services/authService.js), le compte
-- est verrouillé jusqu'à verrouille_jusqu_a. Une connexion réussie remet le
-- compteur à zéro.
-- Pourquoi en base plutôt qu'en mémoire : le verrouillage survit à un
-- redémarrage de l'API et reste exact si plusieurs instances tournent ; un
-- attaquant ne peut pas le contourner en provoquant un redémarrage ou en
-- répartissant ses essais entre instances.
-- Pourquoi en plus de la limitation par IP : un attaquant qui change d'IP à
-- chaque essai (réseau de machines) échappe à la limite par IP, pas à celle-ci.
-- =============================================================================

ALTER TABLE compte
    ADD COLUMN echecs_connexion   SMALLINT    NOT NULL DEFAULT 0,
    ADD COLUMN verrouille_jusqu_a TIMESTAMPTZ NULL,
    ADD CONSTRAINT compte_echecs_positif CHECK (echecs_connexion >= 0);
