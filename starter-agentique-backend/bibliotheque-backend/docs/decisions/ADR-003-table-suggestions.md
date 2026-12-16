# ADR-003 — Table Suggestions et quota de 3 essais par 24 heures

Date : 2026-12-14 · Statut : accepté (structure validée le 2026-12-14 ; décompte des échecs tranché le 2026-12-16)

## Contexte

Le nouveau schéma introduit explicitement la table `Suggestions` avec
`id_suggestion INT`, `Date_heure DATETIME`, `nombre_demande_suggestion INT` et `#Numero_National`.
La relation `Associer (#ISBN, #id_suggestion)` relie les suggestions aux livres proposés.
Un client peut effectuer au maximum 3 essais par 24 heures ; au-delà, il doit attendre
la fin du délai.

## Décision

- Une ligne par essai dans `Suggestions (Id_Suggestion, Date_Heure, Nombre_Demande_Suggestion, #Id_Client)`.
- La relation `Associer (Id_Suggestion, ISBN)` lie directement chaque suggestion aux livres proposés et garantit l'intégrité référentielle vers `Livre`.
- Fenêtre **glissante** de 24 h : le quota est le nombre de lignes du client dont `Date_Heure > now() - 24 h`. `Nombre_Demande_Suggestion` vaut ce nombre + 1.
- `nextAvailableAt` = date de la plus ancienne ligne de la fenêtre + 24 h.
- Vérification et insertion dans une même transaction avec verrou sur la ligne `Client`.
- Proposition : un essai est décompté dès qu'il est accepté par le contrôle de quota, y compris si OpenAI échoue, afin d'éviter qu'un échec provoqué ne contourne la limite. Un client sans emprunt n'est pas décompté (pas d'appel à OpenAI).

## Alternatives écartées

- Compteur unique par client remis à zéro chaque jour à minuit : ne respecte pas « 24 heures » et permet 6 essais en quelques minutes autour de minuit.
- Un champ JSON contenant les livres proposés : rejeté, car `Associer` fournit déjà une relation normalisée et vérifiable vers `Livre`.
- Quota stocké côté navigateur : contournable (A06).

## Conséquences

- Décision du 2026-12-16 : un essai dont l'appel à OpenAI échoue (panne, délai, réponse illisible) **est décompté** ; une réponse dont aucun ISBN n'est un candidat valide est traitée comme un échec (503, décomptée). Rien n'est décompté sans appel à l'IA : client sans emprunt (422), service non configuré, limite globale atteinte, aucun livre candidat.
- Mise en œuvre (jalon 6) : la demande est enregistrée dans une transaction courte (verrou `FOR UPDATE` sur `client`), l'appel à l'IA se fait HORS transaction, puis les livres retenus sont écrits dans `Associer`. Un essai en échec apparaît dans l'historique sans livre. Vérifié par 10 demandes simultanées : exactement 3 acceptées.
- Index `(Id_Client, Date_Heure)` nécessaire.
- La durée de conservation des suggestions est fixée dans ADR-006.
