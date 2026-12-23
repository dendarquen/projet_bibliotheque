# État du projet — Frontend

Dernière mise à jour : 2026-12-22 (liste de souhaits depuis « Mes recommandations »)

## En cours

- [ ] Jalon 3 — authentification : contrôlé contre le backend réel ; relecture humaine attendue.
- [ ] Jalon 4 — détail public d'un livre (`/catalogue/:isbn`), gestion des livres, exemplaires, auteurs et catégories (`/gestion/...`) : tests d'interface réussis, contrat contrôlé contre le backend réel (PostgreSQL 19) ; rendu navigateur non contrôlé ; relecture humaine attendue.
- [ ] Jalon 5 — clients (`/gestion/clients`), emprunts et retours (`/gestion/emprunts`), « Mes emprunts » (`/mon-espace`) : tests d'interface réussis, parcours API réel via le proxy Vite réussi ; rendu navigateur non contrôlé ; relecture humaine attendue.
- [ ] Jalon 6 — « Mes recommandations » (`/mon-espace/recommandations`, T8) : tests d'interface réussis, contrat contrôlé contre le backend réel (sans clé OpenAI) ; parcouru dans Edge au jalon 7 ; relecture humaine attendue.
- [ ] Jalon 7 — accessibilité, remontée d'erreurs, CSP, analyse statique, tests de bout en bout : vérifié ; relecture humaine attendue.
- [ ] Jalon 8 — livraison intégrée (build servi par l’API, e2e configurables) : validé dans une copie propre ; relecture humaine attendue.
- [ ] Validation par l'humain des ADR-001 à ADR-003 et du contrat d'API (catalogue public validé le 2026-12-15)

## À faire

- [ ] Adapter `e2e/parcours.spec.js` : la connexion du bibliothécaire demande désormais un code TOTP (le scénario s'arrêtera à l'étape du code ou à l'activation)
- [ ] Essayer l'activation de la double authentification avec une vraie application d'authentification sur téléphone
- [ ] Test avec un vrai lecteur d'écran (NVDA ou Narrateur) par une personne : les contrôles automatiques ne remplacent pas cet essai
- [ ] Configurer les en-têtes d'ADR-003 (avec `upgrade-insecure-requests` et HSTS) chez l'hébergeur de production (jalon 8)

## Liste de souhaits depuis « Mes recommandations » (2026-12-22)

- `MyRecommendationsPage.jsx` : case « Choisir » sur chaque livre **disponible** de l'historique (aria-label avec le titre ; même livre coché partout ; sélection gardée en changeant de page ; 10 au plus, cases suivantes grisées) ; bouton « Ajouter dans une liste de souhaits (n) » à droite de « Demander des recommandations » (`.reco-actions`) ; envoi direct par `POST /api/me/wishlists` (route existante, **contrat inchangé**), ISBN seuls, dans l'ordre des coches ; protection double clic (ref) ; encadré de réussite avec lien vers « Ma liste de souhaits » ; 400 (livre plus disponible) → livre retiré de la sélection et historique rechargé ; 429 → heure de la prochaine possibilité, sélection gardée. Sélection uniquement dans l'état de la page.
- `refusedIsbns` déplacé de `MyWishlistPage.jsx` vers `src/api/wishlistsApi.js` (partagé, comportement identique).
- `global.css` : `.reco-actions`, `.reco-card-select`.
- `tests/auth.test.jsx` : test « renvoie un visiteur vers la connexion… » rendu stable. Machine chargée (fichiers de test en parallèle), le focus déplacé par `Layout` (requestAnimationFrame) arrivait pendant la saisie de l'e-mail ; le test attend désormais le titre de l'onglet, posé dans la même image. Défaut du test, pas de l'application.

Vérifié (PowerShell) : `npm test` → **250 tests réussis**, 9 ignorés, **6 exécutions sur 6** ; `npm run lint` sans erreur ; `npm run build` réussi. `tests/recommendations.test.jsx` : 7 nouveaux tests (case absente sur un livre indisponible, bouton grisé sans sélection, seuls les ISBN dans l'ordre des coches, un seul envoi malgré un double clic, livre en double coché partout, plafond de 10, refus 400 avec retrait du livre et rechargement, refus 429, aucun stockage navigateur) ; contrôle d'accessibilité axe-core de la page inchangé et réussi. Le test du refus 400 échoue si le retrait du livre refusé est désactivé. Le test du double clic ne prouve pas à lui seul la protection par ref : le bouton déjà grisé bloque aussi le second clic simulé.

Non vérifié : rendu dans un vrai navigateur (alignement des boutons, case en bas des cartes) ; enregistrement contre le backend réel.

## Corrections de l'audit OWASP (2026-12-21)

- **7.4 — Mot de passe provisoire** : page `/mon-mot-de-passe` (`ChangePasswordPage.jsx`), imposée par `RequireRole` et la page de connexion tant que `mustChangePassword` ; message `TEMPORARY_PASSWORD_EXPIRED` à la connexion ; date d'expiration du provisoire affichée et bouton « Réinitialiser le mot de passe » sur la fiche client ; liens « Mon mot de passe » dans les deux espaces.
- **7.2 — Double authentification du bibliothécaire** : 2ᵉ étape de connexion dans `LoginPage.jsx` (code à 6 chiffres, `autocomplete="one-time-code"`, ou code de secours ; nombre de codes restants affiché) ; page `/double-authentification` (`MfaSetupPage.jsx` : génération de la clé, affichage par groupes de 4 et lien `otpauth://`, confirmation par un premier code, 10 codes de secours montrés une seule fois) imposée par `RequireRole` tant que `mfaSetupRequired` ; `canVisit` la réserve au bibliothécaire. Pas de QR code (aucune dépendance ajoutée). Clé, codes et mot de passe uniquement dans l'état des composants.
- Contrat d'API recopié depuis le backend.

Vérifié (PowerShell) : `npm run lint` sans erreur ; `npm test` → **243 tests réussis**, 9 ignorés (tests d'intégration, serveur non lancé) ; `npm run build` réussi. Dont `tests/changePassword.test.jsx` (7) et `tests/mfa.test.jsx` (8 : deux étapes, saisie invalide non envoyée, refus du serveur, délai dépassé, code de secours, activation imposée, affichage unique des codes, page refusée au client ; axe-core sur chaque écran ; aucun stockage navigateur).

Non vérifié : rendu dans un vrai navigateur (Edge) et tests de bout en bout (Playwright) ; contraste des nouveaux éléments (jsdom ne le calcule pas).

## Terminé

- [x] Starter documentaire frontend (PROJECT, règles, ADR, contrat d'API)
- [x] T1 — Dépendances validées et installées : `react`, `react-dom`, `react-router-dom` ; `vite`, `@vitejs/plugin-react`, `vitest`, `jsdom`, `@testing-library/react` (+ `@testing-library/dom`, requis), `@testing-library/user-event` (dev ; Testing Library validée le 2026-12-15).
- [x] T2 (socle) — Proxy `/api`, `.env` racine, seules les variables `VITE_*` exposées, en-têtes de sécurité du serveur de développement, pas de cartes de source en production
- [x] T3 — `src/api/httpClient.js` : cookies, format d'erreur du contrat, délai maximal, crochet 401, réponses invalides, chemin d'API relatif obligatoire
- [x] Conventions de navigation : chemins centralisés dans `src/paths.js`, gabarit `Layout` (lien actif annoncé), page 404
- [x] T4 (partiel) — Error Boundary (`src/components/ErrorBoundary.jsx`) autour du contenu de chaque page : message neutre « Une erreur est survenue, veuillez réessayer. », en-tête toujours utilisable, remise à zéro au changement de page (jalon 3)
- [x] T5 — `/connexion` (libellés, `autocomplete`, bouton désactivé pendant l'envoi, messages 401/429, mot de passe vidé après échec) ; `AuthProvider` (session restaurée par `GET /api/auth/me`, tout 401 → visiteur, état en mémoire uniquement) ; déconnexion dans l'en-tête (échec signalé, état conservé) ; `RequireRole` pour `/mon-espace` (client) et `/gestion` (bibliothécaire) ; retour à la page demandée limité aux chemins internes (anti-redirection ouverte) (jalon 3)
- [x] T6 (partiel) — Page `/catalogue` publique : recherche titre/auteur, filtre par catégorie, pagination, disponibilité en texte, critères dans l'URL, messages de chargement / vide / erreur annoncés

## Audit OWASP (2026-12-21)

Grille « Grille d'audit OWASP – site de gestion des emprunts » (45 contrôles) passée le 2026-12-21 : rapport complet dans `AUDIT_OWASP_2026-12-21.md`, à la racine du dépôt. Résultat : 31 conformes, 7 partiels, 4 non conformes (MFA du bibliothécaire, réinitialisation du mot de passe, alertes, pipeline CI), 3 non applicables. Aucun code modifié. OpenAI simulé : essai réel non fait.

## Remise au client des livres réservés (2026-12-18)

Décisions de l'humain (2026-12-18) : livre par livre ; emprunt daté du jour automatiquement.

- `wishlistsApi.borrowReservation(id)` → `POST /api/reservations/:id/borrow` (corps vide ; contrat mis à jour).
- Onglet « Réservations en cours » (`ManageWishlistsPage.jsx`) : le lien « Prêter » est remplacé par « Marquer comme emprunté » (confirmation en deux temps « Confirmer l'emprunt »). En cas de succès, un message annonce « Emprunt EMP-… enregistré : « titre », exemplaire n° X, pour Nom ». Un refus du serveur s'affiche. La liste est relue dans tous les cas. L'annulation annonce aussi son succès.
- `ConfirmButton` : options `variant` (« primary ») et `accessibleName` (nom complet du bouton pour les lecteurs d'écran, ligne par ligne).
- Sur téléphone (≤ 40rem), le tableau des réservations devient une suite de fiches empilées (CSS seul, intitulés via `data-label`).

Vérifié : `npm test` → 222 réussis, 9 ignorés (un test de `auth.test.jsx` a échoué une fois par lenteur, puis est passé seul et dans la suite complète relancée) ; `npm run lint` OK ; `npm run build` OK ; captures Edge 1280 et 420 px (réservations, confirmation, emprunt enregistré, emprunts) avec axe → 0 problème.

Non vérifié : chaîne réelle avec le backend (migrations 006 et 007 à appliquer), lecteur d'écran réel, autres navigateurs qu'Edge.

## Traitement des listes de souhaits et réservations (2026-12-18)

Décisions de l'humain (2026-12-18) : acter une liste crée des réservations de 7 jours, liste entière, ordre premier arrivé, premier servi ; un exemplaire réservé n'est plus disponible pour les listes suivantes. Contrat d'API mis à jour dans les deux projets.

- `/gestion/souhaits` (`ManageWishlistsPage.jsx`) : onglets « À traiter » (file de la plus ancienne à la plus récente ; bouton « Acter cette liste » sur la seule tête de file ; résultat annoncé ; refus 409 du serveur affiché puis file relue), « Traitées » (résultat par livre, ordre au choix) et « Réservations en cours » (échéance la plus proche d'abord ; « Prêter » mène au nouvel emprunt pour ce client ; « Annuler la réservation » en deux temps). Onglet, ordre et page dans l'adresse (`?onglet=…`), valeurs inconnues ignorées.
- Espace client (`MyWishlistPage.jsx`) : chaque liste indique « En attente de traitement » ou « Traitée le … » ; chaque livre « Réservé pour vous — exemplaire n°…, jusqu'au … », « Non disponible lors du traitement », ou la fin de la réservation (empruntée, annulée, expirée). Composant commun `src/components/WishOutcome.jsx`.
- Nouvel emprunt (`NewLoanPage.jsx`) : les copies réservées ne sont pas proposées au choix, mais un livre dont toutes les copies libres sont réservées reste prêtable avec « Premier exemplaire disponible » (l'API prend la copie réservée du client, refuse celle d'un autre). Exemplaires d'un livre (`CopiesManager.jsx`) : mention « (réservé) ».
- `src/api/wishlistsApi.js` : `processWishlist`, `fetchReservations`, `cancelReservation`, paramètre `status`. Styles « Traitement des listes de souhaits » dans `global.css`.

Vérifié : `npm test` → 220 réussis, 9 ignorés (tests du bibliothécaire réécrits dans `tests/wishlists.test.jsx`, résultat côté client, prêt d'un livre réservé dans `tests/clientsLoans.test.jsx`, onglet réservations dans `tests/accessibility.test.jsx`) ; `npm run lint` sans remarque ; `npm run build` réussi. Dans Edge (API simulée, 1280 et 420 px) : 0 problème axe, aucun débordement.

Non vérifié : parcours avec le backend réel (migrations 006 et 007 à appliquer par l'humain) ; lecteur d'écran réel ; autres navigateurs qu'Edge.

## Listes de souhaits (2026-12-18)

Décisions de l'humain (2026-12-18) : plusieurs listes par client, conservées ; 10 livres par liste, 5 listes par 24 h ; toutes les listes visibles par le bibliothécaire, triées par date et heure ; purge à 12 mois (backend). Contrat d'API mis à jour dans les deux projets (section « Listes de souhaits »).

- Page client `/mon-espace/souhaits` (`src/pages/MyWishlistPage.jsx`) : recherche dans le catalogue, « Ajouter » seulement pour un livre disponible, liste en cours numérotée (Monter / Descendre / Retirer, 10 au plus), « Valider ma liste » (une seule demande malgré un double clic), confirmation puis listes enregistrées repliables. Refus du serveur expliqués sans perdre la liste : livre devenu indisponible marqué dans la liste, limite de 5 listes avec l'heure de la prochaine validation.
- Sécurité : la liste en cours n'existe que dans l'état React (rien dans localStorage, sessionStorage, l'URL ni la console) ; quitter la page avec une liste non validée demande confirmation (`useUnsavedChangesGuard`). Seuls des ISBN sont envoyés ; aucun identifiant de client. Titres affichés par JSX (aucun HTML interprété).
- Page bibliothécaire `/gestion/souhaits` (`src/pages/librarian/ManageWishlistsPage.jsx`) : une carte par liste (date et heure, client avec lien vers sa fiche, livres dans l'ordre du client, disponibilité actuelle) ; ordre « plus récentes / plus anciennes d'abord » gardé dans l'adresse (`?ordre=anciennes`, valeur inconnue ignorée).
- Branchements : `src/api/wishlistsApi.js`, `PATHS` (`clientWishlist`, `librarianWishlists`), routes dans `App.jsx`, fil d'Ariane, lien depuis « Mon espace » et rubrique dans l'accueil Gestion ; `Pagination` accepte un `label` (deux paginations sur une page) ; styles « Listes de souhaits » dans `global.css`.

Vérifié : `npm test` → 213 réussis, 9 ignorés (nouveau `tests/wishlists.test.jsx`, 13 tests ; deux pages ajoutées à `tests/accessibility.test.jsx`) ; `npm run lint` sans remarque ; `npm run build` réussi. Dans Edge (API simulée, 1280 et 420 px) : 0 problème axe, aucun débordement, stockage navigateur vide après validation.

Non vérifié : parcours avec le backend réel (migration 006 à appliquer par l'humain) ; lecteur d'écran réel ; autres navigateurs qu'Edge.

## Recherche de clients : numéro de Registre National hors de l'adresse (2026-12-18)

- Problème : dans « Gestion → Clients », le texte cherché était recopié dans l'URL (`?q=`), y compris un numéro de Registre National, donc gardé dans l'historique du navigateur, les favoris et les journaux ; contraire à `docs/rules/security.md` (aucune donnée sensible dans l'URL).
- `ManageClientsPage.jsx` : une recherche « numéro » (des chiffres, ni lettre ni « @ ») reste en mémoire de la page, l'adresse est remplacée par `/gestion/clients` sans étape d'historique ; la pagination n'y ajoute que `page`. Un nom ou un e-mail reste dans l'adresse comme avant. Une adresse reçue avec un numéro (ancien favori) est nettoyée à l'ouverture, la recherche étant conservée.
- Conséquence voulue : après « Retour » depuis une fiche client, une recherche par numéro n'est pas rétablie (elle n'a été écrite nulle part) ; la liste complète s'affiche.
- Inchangé (contrat d'API) : la requête `GET /api/clients?q=…` porte toujours le numéro dans sa chaîne de requête, vers le backend seulement ; le journal du backend n'enregistre que `req.path`, sans la chaîne de requête. La faire passer dans un corps de requête demanderait une modification du contrat, à proposer à l'humain si souhaité.
- Vérifié : `tests/clientsLoans.test.jsx` (numéro absent de l'adresse mais transmis à l'API, nom présent dans l'adresse, adresse avec numéro nettoyée) ; `npm test` 196 réussis / 9 ignorés ; lint et build OK.
- Non vérifié : dans un navigateur réel avec le backend.

## Lien « Retour » vers la page appelante (2026-12-18)

- Demande de l'humain : toujours pouvoir revenir à la page appelante. Le fil d'Ariane (place dans le site, décision du 2026-12-16) est conservé ; le retour le complète.
- `components/BackLink.jsx`, placé par `Layout.jsx` dans `.page-nav` avant le fil d'Ariane, sur toutes les pages : « ← Retour : <page appelante> ». Au clic, recule dans l'historique de l'onglet (page retrouvée avec sa recherche et son numéro de page). Une nouvelle recherche sur la même page ne compte pas comme page appelante. Sans page appelante (adresse tapée, favori, nouvel onglet) : lien vers la page parente du fil d'Ariane ; rien sur l'accueil.
- Après F5 (accord de l'humain du 2026-12-18) : note `bibliothequeRetour = { from, steps }` dans `history.state` de l'entrée courante. Ni localStorage ni sessionStorage ; disparaît avec l'onglet ; seulement un chemin (jamais le texte d'une recherche) ; vérifiée à la relecture (page connue via `isKnownPage`, 1 ≤ steps ≤ 50), sinon repli vers la page parente. Libellés issus de la liste fixe des pages (aucun nom de client ou de livre).
- L'avertissement « modifications non enregistrées » s'applique à ce lien.
- `tests/accessibility.test.jsx` : l'ancienne attente « aucun lien Retour » devient « exactement un lien Retour, avant le contenu, vers la page parente ».
- Vérifié : `tests/BackLink.test.jsx` (11 tests : appelante, recherche restaurée, même page, repli, F5, 5 notes invalides, aucune recherche dans la note ni rien dans le stockage, avertissement de saisie) ; `npm test` 194 réussis / 9 ignorés ; lint et build OK ; Edge 1280 et 420 px sur toutes les pages (API simulée) : 0 problème axe, aucun débordement ; parcours réel dans Edge : recommandations → fiche du livre → F5 → « Retour : Mes recommandations » → retour effectif, `localStorage` et `sessionStorage` vides.
- Test instable connu (`auth.test.jsx`, « renvoie un visiteur vers la connexion… ») : il échoue aussi SANS le lien de retour (1 fois sur 8, contrôlé en retirant temporairement le composant) ; instabilité antérieure, non corrigée ici.
- Non vérifié : lecteur d'écran réel ; autres navigateurs qu'Edge.
- Point de sécurité relevé ici (recherche de clients recopiée dans l'URL) : corrigé, voir la section suivante.

## Historique des recommandations : présentation conviviale (2026-12-18)

- `MyRecommendationsPage.jsx` : livres proposés en petites cartes (titre-lien, auteurs, catégorie en étiquette, disponibilité, justification de l'IA) ; historique groupé par jour (« Aujourd'hui », « Hier », « Lundi 14 décembre »), chaque demande dans un `<details>` repliable dont l'en-tête est « 11 h 14 · 3 livres proposés ». Seule la plus récente (page 1) est ouverte, sauf juste après une demande (ses livres sont déjà affichés au-dessus). Demande vide : fond discret, « Le service n'a rien pu proposer cette fois-ci. », sans alerte. Le numéro de tentative n'est plus affiché.
- `utils/dates.js` : `localDayKey`, `formatDayLabel`, `formatTime` (jour local, pas UTC).
- `global.css` : section 13 réécrite (`.reco-grid`, `.reco-card`, `.category-tag`, `.reco-day`, `.reco-entry`) ; `.recommendation-list` et `.recommendation-history` supprimées.
- API et contrat inchangés.
- Vérifié : `tests/recommendations.test.jsx` (groupes par jour, en-têtes, ouverture, demande vide, page 2, repli après une demande, libellés de dates) ; `npm test` 183 réussis / 9 ignorés (le test instable connu d'`auth.test.jsx` a échoué une fois puis réussi deux fois) ; lint et build OK ; captures Edge 1280 et 420 px avec API simulée : 0 problème axe, aucun débordement.
- Non vérifié : avec la vraie API (bloquée tant que le crédit OpenAI est épuisé, voir le STATUS du backend) ; lecteur d'écran réel.

## Ergonomie : parcours, listes et formulaires (2026-12-17)

Audit des pages (captures + lecture des parcours), puis trois lots validés par l'humain. Frontend seul ; API et contrat inchangés.

- **Lot A — parcours du bibliothécaire**
  - `components/SuccessPanel.jsx` : encadré commun « Et ensuite ? » après une création (focus sur le titre, première action mise en avant) ; utilisé pour les livres, les clients et les emprunts.
  - `LibrarianHomePage.jsx` : « Actions rapides » (Prêter un livre, Enregistrer un retour, Inscrire un client, Ajouter un livre) + rubriques décrites (description liée par `aria-describedby`, nom du lien inchangé).
  - `ClientFormPage.jsx` : fiche = résumé (e-mail, adresse, Registre National masqué, date d'inscription), « Prêter un livre à ce client », « Modifier les coordonnées » (formulaire à la demande, `aria-expanded`, Annuler rend le focus), puis les emprunts. Après inscription : mot de passe provisoire + suites (prêter, fiche, inscrire un autre, liste).
  - `NewLoanPage.jsx` : `?client=<id>` (`newLoanForClientPath` dans `paths.js`) préremplit le client (relu par `GET /api/clients/:id`, 404 signalé) ; après l'emprunt : autre livre pour ce client, sa fiche, autre client, tous les emprunts.
- **Lot B — listes et recherches**
  - `components/SearchField.jsx` : recherche pendant la frappe (400 ms), Entrée immédiate, bouton « Effacer » (curseur replacé) ; pendant la frappe l'URL est remplacée, une recherche voulue (Entrée, Effacer) ajoute une étape d'historique. Utilisé : catalogue, livres, clients, auteurs (bouton nommé « Afficher tous les auteurs »), recherches client/livre de l'emprunt.
  - `Pagination.jsx` : masquée s'il n'y a qu'une page.
  - Listes vides avec actions : livres (« Afficher tous les livres », « Ajouter un livre »), clients (« Afficher tous les clients », « Inscrire un client »), catalogue (« Afficher tout le catalogue »).
- **Lot C — formulaires**
  - `FormField.jsx` : astérisque CSS sur les libellés des champs `required` (hors du nom accessible), `RequiredNote`, `focusFirstInvalid`.
  - `hooks/useUnsavedChangesGuard.js` : avertissement à la fermeture/au rechargement de l'onglet et au clic sur un lien interne si la saisie n'est pas enregistrée (BrowserRouter : `useBlocker` indisponible). Branché sur les formulaires livre, client et emprunt.
  - « Annuler » : création/modification d'un livre, inscription d'un client (liens vers la liste), emprunt (vers les emprunts), modification d'un client (bouton).
- Tests : `catalogAdmin.test.jsx`, `clientsLoans.test.jsx`, `CatalogPage.test.jsx` (nouveaux parcours, focus, avertissement accepté/refusé, absence d'avertissement sans saisie, listes vides, pagination masquée).
- Vérifié : `npm test` 179 réussis, 9 ignorés ; `npm run lint` ; `npm run build` ; captures Edge 1280 et 420 px (Gestion, fiche client, emprunt avec client prérempli, listes, formulaires) avec API simulée : 0 problème axe, pas de débordement.
- Non vérifié : parcours réels contre l'API et la base ; tests e2e Playwright (`npm run test:e2e`, demandent le backend) ; lecteur d'écran réel. Limite connue : le bouton Précédent du navigateur n'est pas intercepté par l'avertissement de saisie non enregistrée.

## Après l'ajout d'un livre : formulaire vidé et trois choix (2026-12-17)

- `BookFormPage.jsx` : après `POST /api/books` réussi, on reste sur « Ajouter un livre » ; le formulaire est remonté vierge (nouvelle clé : champs, auteurs, exemplaires remis à 1) ; encadré « Livre ajouté » (titre, nombre d'exemplaires) qui reçoit le focus, avec « Voir le livre ajouté » (fiche de gestion `/gestion/livres/:isbn`, choix de l'humain), « Encoder un nouveau livre » (ferme l'encadré, curseur sur l'ISBN) et « Retour à la liste des livres » (liste rechargée depuis l'API). En cas de refus de l'API, la saisie est conservée. Remplace l'ancienne redirection automatique vers la fiche.
- CSS : `.created-book`, `.created-book-actions`.
- Tests (`tests/catalogAdmin.test.jsx`) : formulaire vidé et focus sur la confirmation, chacun des trois choix, saisie conservée après un 409.
- Vérifié : `npm test` 165 réussis, 9 ignorés ; `npm run lint`, `npm run build` ; captures Edge 1280 et 420 px après une création simulée : 0 problème axe, pas de débordement.
- Non vérifié : parcours réel contre l'API et la base.

## Auteurs d'un livre : liste déroulante et création dans la foulée (2026-12-17)

- `AuthorPicker.jsx` (formulaires d'ajout et de modification d'un livre) : la recherche est remplacée par une liste déroulante « Auteur existant » (tous les auteurs, chargés par pages de 100, affichés « Nom, Prénom ») + bouton « Ajouter l'auteur » ; plusieurs auteurs possibles, un auteur choisi disparaît de la liste ; bloc « Créer un nouvel auteur » (Nom, Prénom facultatif) : « Créer et ajouter » (ou Entrée) appelle tout de suite `POST /api/authors` (décision de l'humain : enregistrement immédiat, contrat inchangé) et ajoute l'auteur au livre. Si le livre est ensuite abandonné, l'auteur reste en base (suppression possible depuis la page Auteurs).
- CSS : `.author-picker-block`, `.author-picker-row`, `.author-picker-new`.
- Tests (`tests/catalogAdmin.test.jsx`) : chargement de toutes les pages, ajout de plusieurs auteurs, création dans la foulée sans envoyer le livre, retrait, erreurs de l'API sous « Nom », échec du chargement signalé.
- Vérifié : `npm test` 161 réussis, 9 ignorés (un échec isolé du test intermittent connu de `auth.test.jsx`, puis 3 passages complets réussis), `npm run lint`, `npm run build` ; captures Edge 1280 et 420 px des pages d'ajout et de modification d'un livre (API simulée) : 0 problème axe, pas de débordement.
- Non vérifié : parcours réel contre l'API et la base ; au-delà de quelques centaines d'auteurs, une liste déroulante devient longue à parcourir.

## Nouveau livre : nombre d'exemplaires et maison d'édition (2026-12-17)

- `BookForm.jsx`, en création seulement : « Nombre d'exemplaires disponibles (1 à 50) » (1 par défaut) et « Maison d'édition des exemplaires », envoyés à `POST /api/books` (`copyCount`, `publisher`). En modification, rien ne change : exemplaires gérés un par un sur la fiche.
- Tests (`tests/catalogAdmin.test.jsx`) : valeurs envoyées, erreurs de l'API sous les deux champs (`aria-invalid`), champs absents en modification.
- Vérifié : `npm test` 157 réussis, 9 ignorés (un échec isolé du test intermittent connu de `auth.test.jsx`, puis 3 passages complets réussis), `npm run lint`, `npm run build`.
- Non vérifié : rendu dans un navigateur réel.

## Libellé « Numéro de Registre National » (2026-12-17)

- `ClientForm.jsx` : le champ s'intitule « Numéro de Registre National (11 chiffres, séparateurs acceptés) » à l'inscription et « Nouveau numéro de Registre National (actuel : … ; laisser vide pour le conserver) » à la modification. Tests `tests/clientsLoans.test.jsx` adaptés.
- Étendu ensuite (même jour) : recherches « Nom, e-mail ou numéro de Registre National complet » (`ManageClientsPage.jsx`) et « … du client » (`NewLoanPage.jsx`) ; messages d'erreur du backend renommés de même. `npm test` 155 réussis, lint et build OK.
- Vérifié : `npm test` (155 réussis, 9 ignorés ; un échec isolé du test intermittent connu de `auth.test.jsx`, puis 3 passages complets réussis), `npm run lint`, `npm run build`.

## Redirection après connexion limitée aux pages du rôle (2026-12-17)

- Défaut constaté : session du bibliothécaire terminée sans déconnexion sur `/gestion/emprunts/nouveau`, puis connexion d'un client → renvoi vers cette page → « Accès refusé ».
- Correction : `src/auth/roles.js`, nouvelle fonction `canVisit(path, role)` (`/gestion…` réservé au bibliothécaire, `/mon-espace…` au client, le reste public) ; `safeRedirectTarget` ne garde la page retenue que si elle est permise au rôle, sinon accueil du rôle. Contrôles anti-redirection ouverte inchangés.
- Tests ajoutés dans `tests/auth.test.jsx` (pages de l'autre rôle ignorées, pages permises et publiques conservées, `/gestionnaire` non confondu avec `/gestion`).
- Vérifié : `npm test` (155 réussis, 9 ignorés), `npm run lint`, `npm run build`.
- Non vérifié : le scénario complet dans un navigateur réel (expiration de session puis connexion d'un client).

## Fiche d'un auteur : style d'écriture et ouvrages (2026-12-16)

- Nouvelle page publique `/catalogue/auteurs/:id` (`AuthorDetailPage.jsx`) : nom, rubrique « Style d'écriture » (message si absente), liste « Ouvrages disponibles dans la bibliothèque » (lien vers chaque fiche, catégorie, badge Disponible / Indisponible ; message si vide). Fil d'Ariane : Accueil › Catalogue › Fiche de l'auteur.
- Fiche d'un livre : chaque nom d'auteur est un lien vers sa fiche. Gestion des auteurs : le nom mène à la fiche publique ; zone « Style d'écriture (facultatif) » (500 caractères) en ajout et en modification. En modification, la description est chargée (`GET /api/authors/:id`) avant d'afficher le formulaire, pour ne pas l'effacer par erreur.
- Contrat mis à jour à l'identique avec le backend (`cmp`).
- Vérifié : `npm test` → **145 tests réussis** (9 ignorés) dont 9 nouveaux (lien livre → auteur, affichage du style et des ouvrages, messages si vides, HTML affiché littéralement, 404, création avec style, préremplissage + envoi + erreur sous le champ, fil d'Ariane, page ajoutée au contrôle d'accessibilité) ; `npm run lint` OK ; `npm run build` OK ; captures Edge 1280 et 420 px (fiche auteur, fiche livre, gestion des auteurs, formulaire de modification ouvert) : 0 violation axe, aucun débordement.
- **Non vérifié** : la chaîne réelle navigateur → API → base après migration 005 (la base de développement doit d'abord être migrée).

## Résumé des livres (2026-12-16)

- Fiche du livre : rubrique « Résumé » (titre h2, région nommée) sous les caractéristiques, absente quand `summary` vaut `null`. Texte rendu par React (jamais interprété comme HTML), retours à la ligne conservés (`white-space: pre-line`).
- Formulaire livre (création et modification) : zone « Résumé (facultatif) », `maxLength` 1000, erreur de l'API affichée sous le champ ; `summary` toujours envoyé (champ vidé = résumé effacé). Nouveau composant `TextAreaField` dans `FormField.jsx`.
- Contrat mis à jour à l'identique avec le backend (`cmp`).
- Vérifié : `npm test` → **136 tests réussis** (9 ignorés : intégration sans backend) dont 5 nouveaux (affichage, HTML affiché littéralement sans balise créée, absence de rubrique, envoi en création, préremplissage + erreur sous le champ en modification) ; `npm run lint` OK ; `npm run build` OK ; captures Edge 1280 et 420 px de la fiche et des deux formulaires : 0 violation axe, aucun débordement.
- **Non vérifié** : la chaîne réelle navigateur → API → base après migration 004 (la base de développement doit d'abord être migrée, voir STATUS du backend).

## Nouvelle charte visuelle « bleu nuit + ambre » (2026-12-16)

- Décisions de l'humain : la palette bleu nuit et ambre, et uniquement du style (aucun texte ajouté ni modifié).
- `src/styles/global.css` est réécrit autour de variables de charte (couleurs, arrondis, ombres). Les éléments suivants sont restylés :
  - fond crème, en-tête bleu nuit avec un signet décoratif, rubrique active soulignée en ambre ;
  - boutons : bouton de validation en ambre, secondaires, « danger » ;
  - champs, et formulaires sur panneaux blancs ;
  - barres de recherche, cartes de livres en grille ;
  - tableaux à en-têtes teintés et lignes alternées ;
  - bandeaux d'erreur et de confirmation ;
  - tuiles de l'accueil de la gestion, et accueil en bandeau.
- Le téléphone est pris en charge : l'en-tête passe à la ligne et les tableaux ne débordent plus. Les animations sont coupées si le système le demande (`prefers-reduced-motion`).
- Noms de classes ajoutés, uniquement pour la présentation :
  - `home-page` (HomePage) ;
  - `button-link` sur « Consulter le catalogue », « Ajouter un livre », « Inscrire un client » et « Enregistrer un emprunt ».
- Défaut corrigé au passage : la cellule d'actions du tableau des exemplaires (`td.inline-actions`) devenait une boîte flexible et décalait la ligne. Elle reste maintenant une cellule.
- Vérifié :
  - captures avant et après des 18 pages dans Edge, à 1 280 px et 420 px, avec une API simulée ;
  - axe-core WCAG 2.1 AA, contrastes compris : 0 violation sur les 36 vues ;
  - aucun débordement horizontal ;
  - 132 tests et le lint passent.
- Limite connue : sur téléphone, les tableaux à 5 ou 6 colonnes (emprunts, fiche client) tiennent dans l'écran mais coupent les mots serré. Une présentation en cartes sur mobile demanderait de modifier le balisage.
- Non vérifié : les navigateurs autres qu'Edge, et un lecteur d'écran réel.

## Auteurs : bouton « Afficher tous les auteurs » (2026-12-16)

- Le bouton est affiché à côté de « Rechercher » **seulement pendant une recherche** (critère non vide). Au clic, le champ est vidé, la liste complète revient en page 1 et le focus revient dans le champ, car le bouton disparaît. C'est la même requête que la liste affichée à l'ouverture de la page ; aucun changement de l'API.
- Vérifié :
  - 2 nouveaux tests dans `catalogAdmin.test.jsx` : apparition et disparition du bouton, liste complète, champ vidé, focus ; recherche faite d'espaces ;
  - au total 132 tests et le lint passent ;
  - dans Edge, avec une API simulée : aller-retour au clavier, alignement, et aucune violation axe-core.

## Fil d'Ariane sous le menu (2026-12-16)

- Il remplace le lien « Retour : page appelante » en bas de page. Décisions de l'humain : le fil se place en haut, sous le menu, et l'ancien lien disparaît. Les six anciens liens de retour des pages restent retirés : le fil d'Ariane les couvre.
- `src/components/Breadcrumb.jsx`, monté une fois dans `Layout.jsx` (entre l'en-tête et `<main>`, donc sauté par « Aller au contenu »), et la logique dans `src/navigation/breadcrumbs.js` :
  - **Construction :** la chaîne remonte de page parente en page parente jusqu'à l'accueil (ex. Accueil › Gestion › Livres › Modifier un livre). Le fil est absent de l'accueil ; une adresse inconnue donne « Page introuvable ».
  - **Accessibilité (modèle WAI-ARIA) :** `<nav aria-label="Fil d'Ariane">`, une liste ordonnée, la page courante en `aria-current="page"` et non cliquable, et des séparateurs « › » en CSS que les lecteurs d'écran ne lisent pas.
  - **Libellés fixes :** jamais le nom d'un livre ou d'un client.
  - **Filtres conservés :** un niveau déjà visité garde ses filtres. « Catalogue » ramène au catalogue filtré tel qu'on l'a laissé, grâce à une mémoire de la visite seulement. Les chemins viennent de la liste fixe, jamais de l'URL.
- Supprimés : `BackFooter.jsx`, `backNavigation.js` et leurs tests, ainsi que le pied de page et l'enveloppe `.site-shell` en CSS (la mise en page d'avant est rétablie).
- `eslint.config.js` : `Node` est ajouté aux globales du navigateur, pour `compareDocumentPosition` dans les tests.
- Vérifié :
  - 26 nouveaux tests (logique, composant, et les 18 pages réelles avec la chaîne attendue) ; au total 130 tests et le lint passent ;
  - dans Edge, avec une API simulée : rendu sur grand écran et sur téléphone, retour au catalogue filtré, page introuvable ;
  - axe-core : aucune violation.
- Non vérifié : un lecteur d'écran réel, et les parcours Playwright contre l'API réelle.

## Catalogue : filtre par catégorie appliqué dès le choix (2026-12-16)

- Avant, choisir une catégorie ne changeait rien tant qu'on ne cliquait pas sur « Rechercher » : tous les livres restaient affichés. Désormais, le choix d'une catégorie affiche aussitôt ses seuls livres, en page 1, en gardant le texte saisi. « Toutes les catégories » réaffiche tout. Le texte libre est toujours envoyé seulement à la validation.
- `CatalogSearchForm.jsx` : les champs sont contrôlés au lieu d'être recréés à chaque changement d'URL (la clé `key` est retirée dans `CatalogPage.jsx`). Pourquoi : un formulaire recréé ferait perdre le focus au clavier juste après le choix. La liste affiche maintenant toujours la catégorie de l'URL, y compris pour un lien partagé ouvert avant le chargement des catégories.
- Sécurité : même route, même paramètre et même encodage (`URLSearchParams`). Une requête part par choix, pas par frappe, et la précédente est annulée. Le serveur reste seul juge : un nouveau test backend vérifie le refus des catégories forgées (`catalogQuery.test.js`).
- Vérifié :
  - 5 nouveaux tests : filtre seul, « Toutes », texte conservé, focus conservé, bouton Précédent ;
  - au total 104 tests passés, et le lint ;
  - contrôle dans Edge avec une API simulée : filtre au clavier (flèche) sans clic, focus conservé, Précédent, lien partagé, URL forgée transmise telle quelle au serveur pour validation ;
  - axe-core : aucune violation.

## Mise en forme des pages Auteurs et Catégories (2026-12-16)

- Ce changement porte uniquement sur la présentation : aucune fonction ajoutée, retirée ni modifiée, et aucun texte changé.
  - Classes `manage-page`, `entity-name` et `two-actions` ajoutées dans `ManageAuthorsPage.jsx` et `ManageCategoriesPage.jsx`.
  - Règles CSS limitées à `.manage-page` dans `global.css` : les pages Livres, Clients, Exemplaires et Emprunts, qui partagent `inline-form` et `entity-list`, ne changent pas.
- Champs et boutons ont la même hauteur. Les boutons de formulaire sont alignés sur la ligne des champs, même quand une erreur s'affiche sous un champ.
- Les listes forment un tableau léger : nom, puis colonnes de boutons de largeur commune (grille et `subgrid`). Sur un écran étroit (40rem ou moins), le nom et les boutons s'empilent.
- Vérifié :
  - 99 tests et lint ;
  - captures avant et après dans Edge, à 1 280 px et 420 px, avec une API simulée et des données fictives ;
  - axe-core dans le navigateur (WCAG 2.1 AA, contrastes compris) : aucune violation sur les deux pages.
- Point d'attention, antérieur et sans lien avec ce changement : `tests/auth.test.jsx` (« renvoie un visiteur vers la connexion… ») échoue par intermittence, environ 1 exécution sur 6 sous charge.

## Jalon 8 — livraison intégrée (2026-12-16)

- En production, le build (`dist/`) est servi par l'API Express : une seule origine, et la CSP est posée par l'API. Voir `LIVRAISON.md` à la racine.
- `playwright.config.js` : avec `E2E_BASE_URL`, les parcours visent un serveur existant (l'API qui sert le build) sans lancer `vite preview`.
- Test de contrat des recommandations : l'origine simulée est réglable par `INTEGRATION_FRONTEND_ORIGIN` (`http://localhost:5173` par défaut).
- Vérifié dans une copie propre : `npm ci`, `npm audit` (0 vulnérabilité), 99 tests, lint, build de 312 ko, contrat 9/9 et Playwright 6/6 contre le build servi par Express.

## Jalon 7 — contenu et vérifications (2026-12-16)

- Dépendances de développement validées le 2026-12-16 et installées : `eslint` 9 + `eslint-plugin-react` (le greffon ne prend pas encore en charge ESLint 10), `axe-core`, `@playwright/test` (utilise Edge déjà installé, aucun navigateur téléchargé). `npm audit` : 0 vulnérabilité.
- **Défaut corrigé** : le build était produit en mode DÉVELOPPEMENT, car Vite reprenait `NODE_ENV=development` du `.env` racine partagé avec le backend (557 ko, `jsxDEV`, messages de débogage). `vite.config.js` neutralise ce NODE_ENV pour la commande `build` : 312 ko, plus d'avertissement de taille.
- T2 — `eslint.config.js` (`npm run lint`, 0 problème) : `dangerouslySetInnerHTML`, `eval`, `new Function`, URL `javascript:` et `target=_blank` sans `rel` refusés (vérifié sur un fichier sonde).
- T4 — `src/api/errorReporter.js` : Error Boundary et erreurs globales (`error`, `unhandledrejection`) signalées à `/api/client-errors` ; message nettoyé avant l'envoi, chemin sans paramètres, 5 rapports au plus par chargement, jamais d'erreur en cas d'échec d'envoi.
- T12 — accessibilité : lien « Aller au contenu », titre de l'onglet et focus sur le contenu à chaque changement de page (`Layout.jsx`) ; bouton « Réessayer » sur les échecs de chargement (`LoadError.jsx`). axe-core sans aucune violation WCAG 2.1 A/AA sur les 18 écrans (jsdom) et, contraste compris, dans Edge.
- CSP d'ADR-003 appliquée à `vite preview` ; build sans script ni style en ligne, sans carte de source, sans nom de secret.
- `npm test` : 99 tests réussis (26 nouveaux : `accessibility.test.jsx`, `errorReporter.test.js`, réessai).
- `npm run test:e2e` (Playwright, Edge sans interface, build sous CSP, API réelle) : **6 parcours réussis** — en-têtes de sécurité ; visiteur au clavier (lien d'évitement, recherche) ; bibliothécaire (connexion au clavier, cookie illisible en JavaScript, écrans de gestion, numéro national masqué) ; client (emprunts, recommandations 503 sans perte de quota, déconnexion) ; erreur signalée sans e-mail ; script injecté bloqué par la CSP. Aucune violation de CSP, aucune violation axe.
- SBOM CycloneDX des dépendances livrées : `docs/sbom.cdx.json` (4 composants).
- **Non vérifié** : lecteur d'écran réel (NVDA, Narrateur) ; autres navigateurs que Edge ; en-têtes du serveur de production (hébergement non choisi).

### Commandes ajoutées

- `npm run lint` : analyse statique.
- `npm run test:e2e` : parcours de bout en bout. Prérequis : API démarrée, `npm run build` fait, serveur de développement arrêté (la prévisualisation utilise le port 5173). Le mot de passe des comptes de test est lu dans le `.env` racine, sans être affiché.

## Jalon 6 — vérifications (2026-12-16)

- `src/pages/MyRecommendationsPage.jsx` (quota, demande unique protégée par un ref + bouton désactivé, livres proposés avec disponibilité et justification, messages 422 / 429 avec heure locale de `nextAvailableAt` / 503, historique paginé, demande sans proposition signalée) ; `src/api/recommendationsApi.js` (délai porté à 65 s pour attendre l'IA) ; `ApiError.details` conserve les champs supplémentaires du contrat ; `formatDateTime` (heure locale).
- `npm test` : 73 tests réussis (10 nouveaux dans `tests/recommendations.test.jsx`), aucun avertissement : double clic → une seule demande, texte HTML de l'IA affiché littéralement (aucun élément créé), quota épuisé → bouton désactivé.
- Compatibilité du contrat contre le backend réel, à travers le proxy Vite : `INTEGRATION_API_ORIGIN=http://localhost:5173 node --env-file=../../.env node_modules/vitest/vitest.mjs run tests/integration` → **9 tests réussis** (dont 3 nouveaux : quota, historique, 503 sans décompte quand aucune clé OpenAI n'est configurée).
- `npm run build` réussi (même avertissement de taille de fichier qu'au jalon 5) ; `npm audit` : 0 vulnérabilité.
- **Non vérifié** : rendu dans un navigateur ; réponse réelle d'OpenAI (aucune clé, validation RGPD en attente).

## Jalons 4 et 5 — vérifications (2026-12-15)

- `npm test` : 63 tests réussis (dont 11 du jalon 4 et 9 du jalon 5, Testing Library), aucun avertissement : erreurs de l'API affichées sous chaque champ (`aria-invalid` + `aria-describedby`), 409 affichés tels quels, suppression confirmée en deux temps, mot de passe provisoire affiché une seule fois et rien dans le stockage du navigateur, numéro national jamais prérempli ni renvoyé s'il n'est pas modifié, « Mes emprunts » sans identifiant de client, date du jour locale (pas UTC).
- `npm run build` réussi ; `npm audit` : 0 vulnérabilité.
- Contrôle sur le backend réel (PostgreSQL 19, base du `.env` racine, seed `--reset`) le 2026-12-15 : `INTEGRATION_API_ORIGIN=http://localhost:5173 npx vitest run` → **69 tests réussis** (dont les 6 de compatibilité du contrat `tests/integration/`, à travers le proxy Vite).
- Parcours réel du jalon 5 via le proxy Vite (inscription, prêt, connexion du client, « Mes emprunts », retour) : réussi ; détail dans `STATUS.md` du backend.
- `npm run build` : réussi, avec un avertissement de taille (un fichier JavaScript > 500 ko après minification) ; à traiter en T12 (découpage par `import()` dynamique).
- **Non vérifié** : rendu et saisie des écrans des jalons 4 et 5 dans un navigateur (les parcours sont couverts par Testing Library et par l'API réelle).

## Vérifications du jalon 3 (2026-12-15)

- `npm test` : 43 tests réussis, dont 19 nouveaux (`tests/auth.test.jsx`, Testing Library) : connexion et redirection par rôle, retour à la page demandée, restauration de session, accès refusé au mauvais rôle, utilisateur déjà connecté, messages 401/429, double soumission impossible, déconnexion réussie et en échec, redirections externes refusées (`//…`, `https://…`, `/\…`), Error Boundary sans détail technique, aucune écriture dans `localStorage`/`sessionStorage` ; aucun avertissement dans la console.
- `npm run build` réussi ; ni nom de secret ni `localStorage` dans `dist/`. `npm audit` : 0 vulnérabilité.
- Chaîne réelle (base jetable → seed → API → proxy Vite) : connexion du bibliothécaire, `/me`, déconnexion, rejeu du cookie copié refusé, verrouillage après 5 échecs ; rendu de `/connexion` contrôlé dans Edge sans interface, et `/gestion` sans session redirige vers `/connexion`.
- **Non vérifié** : la connexion saisie dans un vrai navigateur (le contrôle Edge sans interface ne remplit pas de formulaire ; le parcours est couvert par les tests Testing Library et par l'API réelle) ; navigation au clavier et lecteur d'écran (jalon 7).

## Vérifications du jalon 2 (2026-12-15)

- `npm test` : 24 tests réussis (client HTTP, construction des requêtes, écran catalogue avec Testing Library : recherche au clavier, pagination, alerte d'erreur, état de chargement annoncé, affichage littéral d'un titre contenant du HTML) ; aucun avertissement dans la console.
- Contrôle d'intégration `tests/integration/` : 3 tests réussis contre le backend réel rempli par le seed, **à travers le proxy Vite** (catégories, livres disponibles et indisponibles, pagination, filtre). Commande : `INTEGRATION_API_ORIGIN=http://localhost:5173 npx vitest run tests/integration` (ignoré sans cette variable).
- `npm run build` réussi ; aucun nom de secret dans `dist/`.
- `npm audit` : 0 vulnérabilité.
- Rendu réel contrôlé dans Microsoft Edge (mode sans interface) sur la chaîne complète base jetable → seed → API → proxy Vite : liste, disponibilité « Disponible / Indisponible », recherche par auteur, pagination (« Page 2 sur 2 »), lien actif ; police des champs de formulaire corrigée à cette occasion.
- **Non vérifié** à l'époque : l'instance PostgreSQL de développement du projet (contrôlée depuis, voir jalons 4 et 5) ; navigation au clavier et lecteur d'écran (revue d'accessibilité prévue au jalon 7).

## Points d'attention

- `docs/api-contract.md` est partagé avec le backend : toute modification doit être reportée dans les deux projets.
- Codes d'erreur propres au navigateur (`NETWORK_ERROR`, `TIMEOUT`, `INVALID_RESPONSE`) : hors contrat d'API, car jamais renvoyés par le serveur.
- Pas de CSP sur le serveur de développement (incompatible avec le rechargement à chaud) ; la CSP d'ADR-003 relève du serveur de production, à décider.
- La garde `RequireRole` et l'état de session ne servent qu'à l'affichage : l'API refuse elle-même tout accès sans session ou avec le mauvais rôle.
- Les questions ouvertes du backend (décompte d'un essai en échec, durées de conservation) peuvent changer les messages affichés en F4.
