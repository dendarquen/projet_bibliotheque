# Règles de développement — Backend

## Lisibilité

- Des noms explicites pour les variables, fonctions et fichiers.
- Une fonction fait une seule chose. Au-delà d'une trentaine de lignes, envisager de la découper.
- Pas de code mort ni de code commenté conservé « pour plus tard ».
- Les commentaires expliquent pourquoi, pas comment.
- JavaScript moderne en modules ES (`import`/`export`), `async`/`await`.

## Langue

- Code (variables, fonctions, fichiers) : anglais.
- Tables et colonnes de la base : noms du MLD (français), voir `docs/data-model.md`.
- Commentaires, messages d'erreur renvoyés à l'utilisateur et documentation : français.

## Modifications

- Les modifications se limitent à la tâche en cours. Pas de refactorisation non demandée.
- Réutiliser une fonction existante plutôt que la recopier.
- Les erreurs prévisibles (champ vide, donnée absente, quota atteint) produisent un code HTTP adapté et un message compréhensible, au format défini dans `docs/api-contract.md`.
- Toute évolution du schéma de base passe par un fichier de migration numéroté, jamais par une modification manuelle.

## Tests

- Chaque route a des tests : cas nominal, entrée invalide, utilisateur non authentifié (401), mauvais rôle (403), objet d'un autre utilisateur (404).
- Les cas d'abus de `docs/threat-model.md` sont couverts par des tests.
- OpenAI est simulé (mock) dans les tests : aucun appel réel, aucune clé requise.
- La base de test contient uniquement des données fictives et est recréée à chaque exécution.

## Vérification

- Une tâche est terminée quand ses critères d'acceptation (`PROJECT.md`) sont vérifiés.
- `npm test` passe, `npm audit` ne signale aucune vulnérabilité haute ou critique.
- Le terminal n'affiche aucune erreur ni avertissement non expliqué.
