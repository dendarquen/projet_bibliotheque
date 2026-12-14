# Règles de développement — Frontend

## Lisibilité

- Des noms explicites pour les variables, fonctions, composants et fichiers.
- Un composant ou une fonction fait une seule chose. Au-delà d'une trentaine de lignes de logique, envisager de la découper.
- Pas de code mort ni de code commenté conservé « pour plus tard ».
- Les commentaires expliquent pourquoi, pas comment.
- Composants fonctionnels et hooks ; un composant par fichier (`PascalCase.jsx`).

## Langue

- Code (variables, fonctions, composants, fichiers) : anglais.
- Commentaires, textes affichés et documentation : français.

## Modifications

- Les modifications se limitent à la tâche en cours. Pas de refactorisation non demandée.
- Réutiliser une fonction ou un composant existant plutôt que le recopier.
- Les erreurs prévisibles (champ vide, donnée absente, quota atteint) produisent un message compréhensible pour l'utilisateur.
- Tous les appels réseau passent par `src/api/` ; aucun `fetch` dans un composant.

## Accessibilité et ergonomie

- HTML sémantique, libellés associés aux champs, navigation au clavier, contrastes suffisants.
- Messages d'erreur annoncés (`role="alert"`) et placés près du champ concerné.

## Tests

- Tests de composants pour les cas nominaux et d'erreur (401, 403, 404, 422, 429, 503, réponse invalide).
- L'API est simulée dans les tests ; aucune donnée réelle.
- Un test vérifie qu'un texte contenant du HTML s'affiche littéralement.

## Vérification

- Une tâche est terminée quand ses critères d'acceptation (`PROJECT.md`) sont vérifiés.
- La console du navigateur et le terminal n'affichent aucune erreur ; `npm test` et `npm run build` passent ; `npm audit` sans vulnérabilité haute ou critique.
