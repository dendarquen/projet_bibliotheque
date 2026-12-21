# Registre des activités de traitement (RGPD, article 30)

Créé le 2026-12-21 · Tenu par le responsable de traitement · À relire à chaque nouveau traitement ou nouveau sous-traitant

Pourquoi ce registre : le RGPD impose de pouvoir dire, pour chaque usage de données personnelles, **pourquoi** on les traite, **lesquelles**, **qui** les reçoit, **combien de temps** on les garde et **comment** on les protège. Les choix techniques détaillés sont dans `docs/decisions/` (ADR-005 : OpenAI ; ADR-006 : protection des données).

## Responsable de traitement

| Élément | Valeur |
|---|---|
| Organisme | [à compléter : nom et adresse de la bibliothèque] |
| Contact « protection des données » | [à compléter] |
| Délégué à la protection des données (DPO) | [à compléter, ou « non désigné » avec justification] |

## Vue d'ensemble

| N° | Traitement | Personnes concernées | Sous-traitant | Base légale |
|---|---|---|---|---|
| T1 | Gestion des clients (fiches) | Clients | Hébergeur | [à décider, ADR-006] |
| T2 | Comptes et connexion | Clients, bibliothécaires | Hébergeur | [à décider, ADR-006] |
| T3 | Emprunts, retours, réservations | Clients | Hébergeur | [à décider, ADR-006] |
| T4 | Listes de souhaits | Clients | Hébergeur | [à décider, ADR-006] |
| T5 | Recommandations par IA | Clients | Hébergeur, **OpenAI** | [à décider : intérêt légitime ou consentement, ADR-006] |
| T6 | Journaux de sécurité et alertes | Clients, bibliothécaires | Hébergeur | Obligation de sécurité (RGPD, art. 32) |
| T7 | Sauvegardes | Toutes | Hébergeur | Obligation de sécurité (RGPD, art. 32) |

## Fiches

### T1 — Gestion des clients

- **Finalité** : inscrire et identifier les clients de la bibliothèque.
- **Données** : nom, prénom, adresse postale, e-mail, numéro de registre national (nécessité légale à confirmer, ADR-006).
- **Destinataires** : bibliothécaires.
- **Conservation** : tant que le compte est actif ; suppression des comptes inactifs depuis 3 ans après notification (proposé, non implémenté : ADR-006).
- **Sécurité** : numéro national chiffré (AES-256-GCM), jamais renvoyé en liste, masqué en détail, jamais journalisé ; accès réservé au rôle bibliothécaire, avec double authentification.

### T2 — Comptes et connexion

- **Finalité** : authentifier les utilisateurs.
- **Données** : e-mail, empreinte du mot de passe (Argon2id), compteur d'échecs et verrouillage, session ; pour le bibliothécaire, clé TOTP chiffrée et empreintes des codes de secours.
- **Destinataires** : aucun (traitement automatique).
- **Conservation** : session 30 min d'inactivité, 8 h au plus ; données du compte comme T1.
- **Sécurité** : voir `docs/threat-model.md` (AB9, AB22, AB23).

### T3 — Emprunts, retours, réservations

- **Finalité** : gérer les prêts de livres.
- **Données** : lien client–exemplaire, dates d'emprunt, de retour et de réservation. **Sensibles en pratique** : un historique de lecture peut révéler des opinions politiques ou religieuses.
- **Destinataires** : bibliothécaires ; le client pour ses propres emprunts.
- **Conservation** : emprunts entièrement rendus supprimés après 2 ans (`npm run db:purge`, quotidien).
- **Sécurité** : chiffrement du disque de la base (hébergeur, à vérifier au déploiement).

### T4 — Listes de souhaits

- **Finalité** : permettre au client de demander des livres ; réservation dans l'ordre d'arrivée.
- **Données** : liste des livres souhaités, date et heure, résultat du traitement.
- **Destinataires** : bibliothécaires ; le client pour ses propres listes.
- **Conservation** : 12 mois, puis suppression (`npm run db:purge`).

### T5 — Recommandations par IA (OpenAI)

- **Finalité** : proposer au client des livres du catalogue, à sa demande (3 demandes par 24 h au plus).
- **Données envoyées à OpenAI** : catégories et titres des livres déjà empruntés (50 au plus), liste de livres candidats du catalogue (ISBN, titre, catégorie). **Aucune donnée d'identification** : ni nom, ni e-mail, ni numéro national, ni identifiant de compte (ADR-005, ADR-006 ; vérifié par l'audit OWASP du 2026-12-21, contrôle 12.1).
- **Données conservées par l'application** : la demande et les livres recommandés (table `suggestions`), supprimés après 12 mois.
- **Sous-traitant** : OpenAI (API Chat Completions, `https://api.openai.com`). Conditions vérifiées par le responsable de traitement le 2026-12-21 :

  | Point vérifié | Constat | Commentaire |
  |---|---|---|
  | Utilisation pour l'entraînement des modèles | **Non** : les données envoyées par l'API ne servent pas à entraîner les modèles | — |
  | Durée de conservation chez OpenAI | **30 jours** | Choix assumé pour des raisons de sécurité : cette conservation permet à OpenAI de détecter les abus. Option écartée : la « conservation zéro ». Risque limité, car aucune donnée d'identification n'est envoyée. |
  | Transferts hors UE | **Permis** (zone de traitement mondiale) | Aucune zone de traitement limitée à l'Europe n'est disponible pour ce compte. Garanties : **clauses contractuelles types** de la Commission européenne (4 juin 2021) ou **décision d'adéquation** (art. 45 RGPD), selon l'article 4.1 du DPA. |
  | Contrat de sous-traitance (DPA) | **Accepté le 2026-12-18**, selon le responsable de traitement | « OpenAI Data Processing Addendum », version **v.010126**. Détail ci-dessous. |

  Contrat de sous-traitance : ce que garantit le DPA v.010126 (accepté le 2026-12-18, selon le responsable de traitement ; copie à conserver avec la preuve d'acceptation).

  | Article | Garantie |
  |---|---|
  | Préambule, 4.1 | Pour un client établi dans l'EEE, le cocontractant est **OpenAI Ireland Ltd.**, qui traite les données de l'EEE. |
  | 1.1, 1.2 | OpenAI agit comme **sous-traitant** et traite les données uniquement pour fournir le service. |
  | 2.1 | Traitement **sur instructions** du client. Les réglages faits dans les outils de configuration d'OpenAI (dont les « Hosted tools ») **valent instructions**. |
  | 2.2 | Information du client si une instruction lui semble illégale, ou en cas de demande d'une autorité. |
  | 2.3 | Personnel d'OpenAI tenu à la **confidentialité**. |
  | 2.4 | Les demandes des personnes concernées (accès, effacement…) sont **renvoyées au client** ; OpenAI l'aide à y répondre. |
  | 2.5 | Mesures de sécurité techniques et organisationnelles. |
  | 2.6 | Aide pour une analyse d'impact (AIPD) si elle est nécessaire. |
  | 2.7 | **Notification des violations de données** « sans retard injustifié ». |
  | 2.8 | Documentation de conformité ou audit, au plus une fois par an, sur demande écrite. |
  | 2.9, 2.10 | Sous-traitants ultérieurs autorisés de façon générale, listés sur https://platform.openai.com/subprocessors ; tout changement est annoncé, avec **30 jours pour s'y opposer** ; obligations équivalentes imposées à ces sous-traitants. |
  | 2.11 | **Restitution ou suppression** des données en fin de contrat, sur instruction du client. |
  | 3.1 | Le **client** doit avoir informé les personnes concernées et disposer d'une base légale : c'est la question ouverte d'ADR-006. |
  | 3.3 | Le **client** est responsable de ses réglages (conservation, suppression…) : c'est pourquoi les outils hébergés inutiles doivent être désactivés. |
  | Annexe 1, point 5 | Aucune donnée sensible n'est censée être transmise : c'est cohérent avec T5, où ni identité ni historique nominatif n'est envoyé. |

  Paramétrage de l'organisation OpenAI (« Data controls › Hosted tools », capture du 2026-12-21). Ces outils concernent l'API Responses ; **l'application n'en utilise aucun**, car elle appelle seulement Chat Completions.

  | Outil hébergé | Réglage constaté | Recommandation (minimisation) |
  |---|---|---|
  | MCP | Activé pour tous les projets | **Désactiver** : non utilisé |
  | Recherche web | Désactivé | Conserver |
  | Recherche de fichiers (File search) | Activé pour tous les projets | **Désactiver** : non utilisé. Ce service stocke des fichiers chez OpenAI. |
  | Génération d'images | Désactivé | Conserver |
  | Interpréteur de code | Désactivé | Conserver |
  | Accès réseau des conteneurs | Désactivé | Conserver |

- **Information des personnes** : à prévoir (ADR-006, question ouverte). Le client doit savoir que ses demandes passent par un service d'IA situé hors UE.
- **Sécurité** : clé API seulement côté serveur ; prompts et réponses jamais journalisés ; réponse filtrée contre le catalogue ; **plafond de dépense de 10,00 $** fixé dans le tableau de bord OpenAI le 2026-12-21 (audit, contrôle 16.1) : au-delà, OpenAI refuse les appels et l'application répond « service indisponible » ; la demande reste décomptée du quota du client (décision du 2026-12-16).

### T6 — Journaux de sécurité et alertes

- **Finalité** : détecter et retracer les incidents de sécurité, et les actions du bibliothécaire.
- **Données** : identifiants techniques (UUID de compte, de prêt…), type d'événement, date, adresse IP pour les événements de connexion et de limite de débit. Jamais : mot de passe, e-mail, numéro national, texte saisi (masquage automatique).
- **Destinataires** : responsable technique ; outil de surveillance de l'hébergeur.
- **Conservation** : 12 mois (proposé, ADR-006 ; relève de l'hébergeur).

### T7 — Sauvegardes

- **Finalité** : restaurer les données en cas d'incident.
- **Données** : copie complète de la base.
- **Conservation** : [à fixer avec l'hébergeur].
- **Sécurité** : sauvegardes chiffrées avec une clé distincte (`BACKUP_ENCRYPTION_KEY`), et copie hors serveur.

## Historique

| Date | Modification |
|---|---|
| 2026-12-21 | Création du registre ; fiche T5 complétée avec les conditions d'OpenAI vérifiées par le responsable de traitement (entraînement, conservation, transferts, paramétrage des outils hébergés). |
| 2026-12-21 | Fiche T5 : DPA OpenAI v.010126, accepté le 2026-12-18 ; garanties de transfert (clauses contractuelles types ou décision d'adéquation, art. 4.1). |
| 2026-12-21 | Fiche T5 : plafond de dépense OpenAI de 10,00 $ fixé par le responsable de traitement. |
