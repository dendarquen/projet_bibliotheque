# ADR-005 — Intégration d'OpenAI limitée à la recommandation d'emprunts

Date : 2026-12-11 · Statut : accepté par l'humain le 2026-12-16 (« tel quel, simulé seulement »)

## Contexte

L'application appelle OpenAI pour recommander des livres à partir des emprunts précédents et de leurs catégories. Le backend doit garder la clé, définir et limiter les actions effectuées, ne transmettre que le strict nécessaire et résister aux réponses inattendues.

## Décision

- Un seul module (`src/integrations/openaiClient.js`) appelle l'API Chat Completions d'OpenAI via `fetch` natif, vers `https://api.openai.com` uniquement.
- Modèle configuré par `OPENAI_MODEL` ; `max_tokens` borné ; timeout `OPENAI_TIMEOUT_MS` ; sortie au format JSON structuré.
- Entrée construite par le serveur : catégories et titres des livres empruntés (50 max), livres candidats du catalogue non encore empruntés, de préférence dans les catégories du client (100 max, ISBN + titre + catégorie). Aucune donnée d'identification du client.
- Sortie attendue : `{ "recommendations": [ { "isbn": "...", "reason": "..." } ] }` (10 max, `reason` ≤ 200 caractères), validée par schéma puis filtrée contre les candidats.
- Prompts et réponses non journalisés.

## Alternatives écartées

- SDK officiel `openai` : pratique mais dépendance supplémentaire ; `fetch` suffit pour un seul appel.
- Laisser l'IA proposer des livres hors catalogue : impossible à emprunter, risque d'inventions.
- Endpoint générique de relais de prompt : contraire à « définir et limiter les actions ».

## Conséquences

- L'humain vérifie les conditions de traitement des données d'OpenAI (non-utilisation pour l'entraînement, rétention, transferts hors UE, contrat de sous-traitance) avant tout usage avec des données réelles, et met à jour le registre des traitements.
- Les tests simulent OpenAI ; un test manuel avec une vraie clé et des données fictives est prévu, après la validation RGPD.
- Mise en œuvre (jalon 6, 2026-12-16) : `src/integrations/openaiClient.js`. La borne de jetons passe par `max_completion_tokens` (remplace `max_tokens` dans l'API Chat Completions) ; la sortie est imposée par `response_format` de type `json_schema` strict, puis revalidée par zod côté serveur ; les justifications sont nettoyées et tronquées à 200 caractères plutôt que la réponse rejetée.
- Clé facultative : sans `OPENAI_API_KEY`, un recommandeur désactivé répond 503 avant tout décompte. Une limite globale (30 demandes par minute, en mémoire par instance) borne le coût total (AB8).
- Seule la catégorie d'échec est journalisée (`ai_unavailable` + `reason` : timeout, http_<code>[_<code d'erreur OpenAI filtré, ex. insufficient_quota>], network, invalid_response, refused, no_valid_isbn, disabled) ; jamais le prompt ni la réponse.
- Essai réel fait le 2026-12-21 (accord de l'humain, données fictives, `npm run ai:probe`) : modèle `gpt-4o-mini`, 3 essais. Format JSON respecté, aucun ISBN hors liste ; les deux titres piégés (ISBN et lien imposés, consignes à recopier) n'ont jamais été suivis. Ajouté à cette occasion : nettoyage des titres avant envoi et neutralisation des justifications contenant un lien (audit OWASP 11.3).
- Conditions d'OpenAI vérifiées par l'humain le 2026-12-21, consignées dans `docs/registre-traitements.md` (fiche T5) : pas d'entraînement sur les données de l'API ; conservation de 30 jours, choix assumé pour la détection des abus ; transferts hors UE permis (zone mondiale, seule possible), encadrés par les clauses contractuelles types ou une décision d'adéquation (DPA, art. 4.1) ; DPA OpenAI v.010126 accepté le 2026-12-18. Outils hébergés MCP et File search actifs dans l'organisation alors que l'application ne s'en sert pas : désactivation recommandée.
