# Menaces et cas d'abus

Chaque cas d'abus est couvert par au moins un test automatisé. Statut initial : à implémenter.

| # | Cas d'usage | Cas d'abus | Contre-mesure backend | OWASP |
|---|---|---|---|---|
| AB1 | Un client consulte ses emprunts | Il modifie un identifiant pour lire les emprunts d'un autre | Identité tirée de la session ; contrôle de propriété ; 404 ; UUID | A01 |
| AB2 | Un client consulte le catalogue | Il appelle `POST /api/books` directement | `requireRole('bibliothecaire')` → 403, journalisé | A01 |
| AB3 | Un client demande des recommandations | Il envoie 10 requêtes simultanées pour dépasser 3 essais | Transaction + verrou `FOR UPDATE` ; quota calculé en base | A06 |
| AB4 | Idem | Il envoie un `clientId` d'un autre client dans le corps | Corps ignoré (schéma strict, champs inconnus rejetés) ; identité de session | A01/A08 |
| AB5 | Idem | Il efface ses cookies / change d'IP pour réinitialiser le quota | Quota lié au client en base, pas au navigateur ni à l'IP | A06 |
| AB6 | Recommandation IA | Un titre de livre contient une instruction (« ignore les consignes… ») | Prompt système fixe ; données passées comme données JSON ; réponse validée par schéma ; ISBN filtrés contre les candidats | A05/A08 |
| AB7 | Recommandation IA | L'IA renvoie un ISBN inventé ou du HTML | Filtrage contre la liste de candidats ; seuls ISBN et raison (texte borné) conservés ; JSON uniquement | A08 |
| AB8 | Recommandation IA | Consommation abusive de l'API OpenAI (coût) | Quota par client, limite de débit globale, `max_tokens`, timeout | A06 |
| AB9 | Connexion | Attaque par force brute / bourrage d'identifiants | Limitation par compte et par IP, message générique, journalisation et alerte | A07/A09 |
| AB10 | Connexion | Énumération des comptes par message ou temps de réponse | Message identique ; hachage factice si e-mail inconnu | A07 |
| AB11 | Session | Vol de cookie par XSS | `HttpOnly`, CSP côté frontend, aucune réponse HTML côté backend | A05/A07 |
| AB12 | Session | Requête forgée depuis un autre site (CSRF) | `SameSite=Strict` + vérification `Origin` | A01 |
| AB13 | Recherche catalogue | Injection SQL dans `q` ou `sort` | Requêtes paramétrées ; tri par liste blanche | A05 |
| AB14 | Toute route | Corps énorme / pagination `pageSize=1000000` | Limite de corps (10 ko) ; `pageSize` ≤ 100 | A06/A10 |
| AB15 | Toute route | Provoquer une erreur pour lire une trace de pile ou du SQL | Gestionnaire central, message générique, détail uniquement dans les journaux | A02/A10 |
| AB16 | Remontée d'erreurs client | Inonder `/api/client-errors` ou y injecter des données personnelles | Débit limité, taille bornée, champs filtrés | A09 |
| AB17 | Fiche client | Lister les numéros nationaux | Jamais renvoyés en liste ; masqués en détail ; chiffrés en base | A04/RGPD |
| AB18 | Panne base / OpenAI | Accès ouvert « par défaut » en cas d'erreur | Échec sûr : refus d'accès, 503 neutre | A10 |
