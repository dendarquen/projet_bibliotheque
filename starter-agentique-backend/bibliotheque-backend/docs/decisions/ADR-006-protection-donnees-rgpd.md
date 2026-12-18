# ADR-006 — Protection des données personnelles (RGPD)

Date : 2026-12-11 · Statut : proposé, à valider

## Contexte

L'application traite des données personnelles de clients (identité, adresse, e-mail, numéro national, historique d'emprunts). L'historique d'emprunts révèle des centres d'intérêt (politique, religion…) et le numéro national est une donnée à forte sensibilité.

## Décision

- Minimisation : le numéro national n'est collecté que si sa nécessité est confirmée ; il est chiffré (AES-256-GCM, clé `DATA_ENCRYPTION_KEY`), jamais renvoyé en liste, masqué en détail, jamais journalisé.
- Pseudonymisation : identifiants UUID dans l'API et les journaux.
- Aucune donnée d'identification envoyée à OpenAI (ADR-005).
- Conservation proposée : emprunts clôturés anonymisés après 2 ans ; suggestions supprimées après 12 mois ; journaux de sécurité conservés 12 mois ; compte inactif depuis 3 ans supprimé après notification.
- Base et sauvegardes chiffrées au repos (chiffrement disque de l'hébergeur).
- Données fictives uniquement en développement et en test.

## Alternatives écartées

- Conserver le numéro national comme clé primaire : propagation de la donnée dans toutes les tables et URL.
- Envoyer l'historique complet nominatif à OpenAI : non nécessaire au traitement.

## Conséquences

- **Questions ouvertes pour l'humain** : nécessité légale du numéro national ; durées de conservation ; base légale du traitement de recommandation (intérêt légitime ou consentement) ; information des clients sur l'usage de l'IA.
- Purge implémentée au jalon 7 (décision du 2026-12-16) : `npm run db:purge` (`--dry-run` pour simuler) supprime les suggestions de plus de 12 mois et les emprunts entièrement rendus depuis plus de 2 ans (suppression, et non anonymisation : le lien client-livre disparaît). À planifier chaque jour chez l'hébergeur.
- Listes de souhaits (décision du 2026-12-18) : supprimées après 12 mois par la même purge, comme les suggestions (elles révèlent aussi des centres d'intérêt) ; leurs réservations (migration 007) partent avec elles.
- Non traité : suppression des comptes inactifs depuis 3 ans (la notification préalable n'existe pas) ; conservation des journaux (relève de l'hébergeur).
- Le journal ne reçoit plus que des rapports d'erreur du frontend nettoyés (e-mails, numéros, identifiants effacés) : `src/security/scrubText.js`.
