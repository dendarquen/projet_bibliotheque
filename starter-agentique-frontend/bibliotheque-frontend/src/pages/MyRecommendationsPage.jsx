// Espace client : recommandations de lecture par IA (F6, jalon 6).
//
// Comment : affiche le quota (3 demandes sur 24 h glissantes), lance une
// demande sans double envoi, présente les livres proposés en cartes, puis
// l'historique groupé par jour, chaque demande étant repliable.
// Pourquoi le serveur reste seul juge : le bouton désactivé n'est qu'un
// confort ; c'est l'API qui compte les demandes (AB3, AB5).
// Pourquoi tout passe par JSX : titres et justifications viennent de l'API et
// de l'IA ; JSX les échappe, aucun HTML n'est jamais interprété (AB7).
//
// Ajout du 2026-12-22 : des livres disponibles de l'historique peuvent être
// cochés puis enregistrés comme nouvelle liste de souhaits, via la route
// existante POST /api/me/wishlists (aucun changement d'API).
// Pourquoi la sélection vit SEULEMENT dans l'état de la page : rien n'est
// stocké dans le navigateur (docs/rules/security.md).
// Pourquoi le serveur reste seul juge ici aussi : il revérifie la
// disponibilité de chaque livre, la limite de 10 livres et celle de 5 listes
// par 24 h ; les cases et le bouton grisé ne sont qu'un confort (AB20).

import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchQuota, fetchRecommendationHistory, requestRecommendations } from '../api/recommendationsApi.js';
import { createWishlist, MAX_BOOKS_PER_WISHLIST, refusedIsbns, WISHLIST_DAILY_LIMIT } from '../api/wishlistsApi.js';
import { AvailabilityBadge } from '../components/AvailabilityBadge.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { LoadError } from '../components/LoadError.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { SuccessPanel } from '../components/SuccessPanel.jsx';
import { useApiData } from '../hooks/useApiData.js';
import { bookPath, PATHS } from '../paths.js';
import { formatDateTime, formatDayLabel, formatTime, localDayKey } from '../utils/dates.js';

// Messages par code d'erreur du contrat. Pourquoi décider d'après le code et
// non le texte : le texte du serveur peut évoluer, le code est contractuel.
function messageFor(error) {
  switch (error.code) {
    case 'NO_LOAN_HISTORY':
      return "Les recommandations se basent sur vos emprunts : empruntez d'abord un livre, puis revenez ici.";
    case 'QUOTA_EXCEEDED':
      return error.details?.nextAvailableAt
        ? `Vous avez atteint la limite de 3 demandes sur 24 heures. Prochaine demande possible le ${formatDateTime(error.details.nextAvailableAt)}.`
        : 'Vous avez atteint la limite de 3 demandes sur 24 heures. Merci de patienter.';
    case 'AI_UNAVAILABLE':
      return 'Le service de recommandation est indisponible pour le moment. Réessayez plus tard.';
    default:
      return error.message;
  }
}

// Messages d'échec de l'enregistrement d'une liste de souhaits (même principe :
// d'après le code). `removed` : nombre de livres retirés de la sélection
// parce que le serveur les a refusés.
function wishMessageFor(error, removed) {
  switch (error.code) {
    case 'QUOTA_EXCEEDED':
      return error.details?.nextAvailableAt
        ? `Vous avez atteint la limite de ${WISHLIST_DAILY_LIMIT} listes de souhaits sur 24 heures. Prochain enregistrement possible le ${formatDateTime(error.details.nextAvailableAt)}. Votre sélection est conservée.`
        : `Vous avez atteint la limite de ${WISHLIST_DAILY_LIMIT} listes de souhaits sur 24 heures. Merci de patienter.`;
    case 'VALIDATION_ERROR':
      return removed > 0
        ? "Certains livres ne sont plus disponibles (empruntés ou réservés entre-temps) : ils ont été retirés de votre sélection. Vérifiez-la, puis cliquez à nouveau sur « Ajouter dans une liste de souhaits »."
        : error.message;
    default:
      return error.message;
  }
}

function QuotaSummary({ quota }) {
  if (quota.status === 'error') return <ErrorMessage>{quota.error.message}</ErrorMessage>;
  if (!quota.data) return <p role="status">Chargement de votre quota…</p>;
  const { remaining, limit, nextAvailableAt } = quota.data;
  return (
    <p>
      Demandes restantes : <strong>{remaining} sur {limit}</strong> (sur 24 heures glissantes).
      {remaining === 0 && nextAvailableAt && ` Prochaine demande possible le ${formatDateTime(nextAvailableAt)}.`}
    </p>
  );
}

// Case « Choisir » d'un livre de l'historique. Seulement pour un livre
// disponible : un livre indisponible serait de toute façon refusé par l'API.
// Pourquoi un aria-label avec le titre : toutes les cases portent le même mot
// visible ; le lecteur d'écran doit dire QUEL livre est coché. Il commence par
// le mot visible « Choisir », pour qu'une commande vocale le trouve.
// Liste pleine : les cases non cochées sont grisées (10 livres au plus).
function SelectBox({ book, select }) {
  const checked = select.selectedIsbns.has(book.isbn);
  return (
    <label className="reco-card-select">
      <input
        type="checkbox"
        checked={checked}
        disabled={!checked && select.full}
        onChange={() => select.onToggle(book)}
        aria-label={`Choisir « ${book.title} » pour une liste de souhaits`}
      />
      Choisir
    </label>
  );
}

// Petite carte d'un livre proposé : titre (lien vers la fiche), auteurs,
// catégorie en étiquette, disponibilité, et justification de l'IA si fournie.
// Pourquoi un niveau de titre réglable : la carte est sous un h2 (résultat)
// ou sous un h3 (jour de l'historique) ; la hiérarchie des titres doit rester
// continue pour les lecteurs d'écran.
// `select` (historique seulement) : de quoi afficher la case « Choisir ».
function RecommendedBook({ book, headingLevel, select }) {
  const Heading = `h${headingLevel}`;
  return (
    <article className="reco-card">
      <Heading className="reco-card-title">
        <Link to={bookPath(book.isbn)}>{book.title}</Link>
      </Heading>
      <p className="reco-card-authors">{book.authors.length > 0 ? book.authors.join(', ') : 'Auteur inconnu'}</p>
      <p className="reco-card-tags">
        <span className="category-tag">{book.category}</span>
        <AvailabilityBadge available={book.available} />
      </p>
      {book.reason && <p className="recommendation-reason">{book.reason}</p>}
      {select && book.available && <SelectBox book={book} select={select} />}
    </article>
  );
}

function RecommendedBooks({ books, headingLevel, select }) {
  return (
    <ul className="reco-grid">
      {books.map((book) => (
        <li key={book.isbn}>
          <RecommendedBook book={book} headingLevel={headingLevel} select={select} />
        </li>
      ))}
    </ul>
  );
}

// Regroupe les demandes (déjà triées de la plus récente à la plus ancienne)
// par jour local. Pourquoi : « Aujourd'hui / Hier / lundi 15 décembre » se
// parcourt plus vite qu'une suite de dates complètes.
function groupByDay(items) {
  const groups = [];
  for (const entry of items) {
    const key = localDayKey(entry.createdAt);
    const last = groups.at(-1);
    if (last && last.key === key) last.entries.push(entry);
    else groups.push({ key, label: formatDayLabel(entry.createdAt), entries: [entry] });
  }
  return groups;
}

// Une demande passée, repliable. Pourquoi <details> : élément natif, ouvrable
// au clavier et annoncé par les lecteurs d'écran, sans code à écrire ; seule
// la plus récente est ouverte pour garder la page courte.
function HistoryEntry({ entry, open, select }) {
  const count = entry.books.length;
  return (
    <details className={`reco-entry${count === 0 ? ' reco-entry-empty' : ''}`} open={open}>
      <summary>
        <span className="reco-entry-time">{formatTime(entry.createdAt)}</span>
        <span className="reco-entry-count">
          {count === 0 ? 'Aucune proposition' : `${count} livre${count > 1 ? 's' : ''} proposé${count > 1 ? 's' : ''}`}
        </span>
      </summary>
      {count === 0 ? (
        <p className="reco-entry-note">Le service n'a rien pu proposer cette fois-ci.</p>
      ) : (
        <RecommendedBooks books={entry.books} headingLevel={4} select={select} />
      )}
    </details>
  );
}

function RecommendationHistory({ data, openNewest, select }) {
  const groups = groupByDay(data.items);
  // Seule la toute première demande de la première page est ouverte, sauf si
  // ses livres viennent d'être affichés juste au-dessus (pas de doublon).
  const newestId = openNewest && data.page === 1 ? data.items[0]?.id : null;
  return (
    <div className="reco-history">
      {groups.map((group) => (
        <section key={group.key ?? 'inconnu'} className="reco-day" aria-labelledby={`reco-day-${group.key}`}>
          <h3 id={`reco-day-${group.key}`} className="reco-day-title">{group.label}</h3>
          {group.entries.map((entry) => (
            <HistoryEntry key={entry.id} entry={entry} open={entry.id === newestId} select={select} />
          ))}
        </section>
      ))}
    </div>
  );
}

export function MyRecommendationsPage() {
  const [historyPage, setHistoryPage] = useState(1);
  const quota = useApiData((signal) => fetchQuota({ signal }), []);
  const history = useApiData((signal) => fetchRecommendationHistory({ page: historyPage }, { signal }), [historyPage]);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  // Pourquoi un ref en plus de l'état : deux clics très rapides arrivent avant
  // que React ait réaffiché le bouton désactivé ; le ref bloque le second
  // immédiatement (pas de double demande, donc pas de quota gaspillé).
  const inFlight = useRef(false);

  // Sélection pour la liste de souhaits : livres cochés, dans l'ordre des
  // coches (= ordre de préférence envoyé au serveur). Gardée en changeant de
  // page d'historique, puisqu'elle appartient à la page entière.
  const [selection, setSelection] = useState([]);
  const [wishSending, setWishSending] = useState(false);
  const [wishSaved, setWishSaved] = useState(null);
  const [wishError, setWishError] = useState(null);
  // Même protection contre le double clic : une seule liste enregistrée.
  const wishInFlight = useRef(false);

  async function handleRequest() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError(null);
    setResult(null);
    try {
      const { suggestion } = await requestRecommendations();
      setResult(suggestion);
      setHistoryPage(1);
    } catch (requestError) {
      setError(requestError);
    } finally {
      inFlight.current = false;
      setSending(false);
      // Le quota et l'historique ont pu changer, même en cas d'échec décompté.
      quota.reload();
      history.reload();
    }
  }

  // Cocher / décocher un livre. Au-delà de 10, rien n'est ajouté (les cases
  // sont déjà grisées ; ce contrôle couvre un clic qui passerait quand même).
  function toggleBook(book) {
    setWishSaved(null);
    setSelection((current) => {
      if (current.some((chosen) => chosen.isbn === book.isbn)) {
        return current.filter((chosen) => chosen.isbn !== book.isbn);
      }
      if (current.length >= MAX_BOOKS_PER_WISHLIST) return current;
      return [...current, { isbn: book.isbn, title: book.title }];
    });
  }

  async function handleAddToWishlist() {
    if (wishInFlight.current || selection.length === 0) return;
    wishInFlight.current = true;
    setWishSending(true);
    setWishError(null);
    setWishSaved(null);
    // Seuls les ISBN partent : le serveur relit titres et disponibilité, et
    // reconnaît le client par sa session (aucun identifiant envoyé, AB4).
    const sentIsbns = selection.map((book) => book.isbn);
    try {
      const { wishlist } = await createWishlist(sentIsbns);
      setWishSaved(wishlist);
      setSelection([]);
    } catch (requestError) {
      // Livres refusés (plus disponibles) : retirés de la sélection, et
      // l'historique est rechargé pour afficher leur disponibilité à jour.
      const refused = refusedIsbns(requestError, sentIsbns);
      if (refused.size > 0) {
        setSelection((current) => current.filter((book) => !refused.has(book.isbn)));
        history.reload();
      }
      setWishError({ error: requestError, removed: refused.size });
    } finally {
      wishInFlight.current = false;
      setWishSending(false);
    }
  }

  const quotaReached = quota.data?.remaining === 0;
  const select = {
    selectedIsbns: new Set(selection.map((book) => book.isbn)),
    full: selection.length >= MAX_BOOKS_PER_WISHLIST,
    onToggle: toggleBook,
  };

  return (
    <section>
      <h1>Mes recommandations</h1>
      <p>
        Des livres du catalogue que vous n'avez pas encore empruntés, proposés par une intelligence artificielle
        d'après les titres et catégories de vos emprunts. Aucune donnée d'identification ne lui est transmise.
      </p>

      <QuotaSummary quota={quota} />
      {/* Les deux actions côte à côte : la liste de souhaits à droite. */}
      <div className="reco-actions">
        <button type="button" onClick={handleRequest} disabled={sending || quotaReached}>
          {sending ? 'Demande en cours…' : 'Demander des recommandations'}
        </button>
        <button type="button" onClick={handleAddToWishlist} disabled={wishSending || selection.length === 0}>
          {wishSending ? 'Enregistrement…' : `Ajouter dans une liste de souhaits (${selection.length})`}
        </button>
      </div>
      <p className="form-note">
        {select.full
          ? `Maximum atteint : ${MAX_BOOKS_PER_WISHLIST} livres par liste de souhaits.`
          : `Cochez « Choisir » sur des livres disponibles de l'historique (${MAX_BOOKS_PER_WISHLIST} au plus), puis ajoutez-les dans une liste de souhaits.`}
      </p>
      {sending && <p role="status">Recherche de recommandations, cela peut prendre quelques secondes…</p>}
      {error && <ErrorMessage>{messageFor(error)}</ErrorMessage>}
      {wishError && <ErrorMessage>{wishMessageFor(wishError.error, wishError.removed)}</ErrorMessage>}
      {wishSaved && (
        <SuccessPanel
          id="wish-saved-title"
          title="Liste de souhaits enregistrée"
          actions={[{ label: 'Voir mes listes de souhaits', to: PATHS.clientWishlist }]}
        >
          <p>
            {wishSaved.books.length} livre{wishSaved.books.length > 1 ? 's' : ''} enregistré
            {wishSaved.books.length > 1 ? 's' : ''} le {formatDateTime(wishSaved.createdAt)}. Le bibliothécaire traite
            les listes dans leur ordre d'arrivée.
          </p>
        </SuccessPanel>
      )}

      {result && (
        <section aria-labelledby="result-title">
          <h2 id="result-title">Livres proposés</h2>
          <p role="status">
            {result.books.length} livre(s) proposé(s). Il vous reste {result.remaining} demande(s) sur 24 heures.
          </p>
          <RecommendedBooks books={result.books} headingLevel={3} />
        </section>
      )}

      <h2>Historique de mes demandes</h2>
      {history.status === 'error' && <LoadError error={history.error} onRetry={history.reload} />}
      {history.status === 'loading' && !history.data && <p role="status">Chargement de l'historique…</p>}
      {history.data && history.data.total === 0 && <p>Aucune demande pour l'instant.</p>}
      {history.data && history.data.total > 0 && (
        <>
          <p className="form-note">
            Cliquez sur une demande pour l'ouvrir ou la refermer. La disponibilité affichée est celle
            d'aujourd'hui.
          </p>
          <RecommendationHistory data={history.data} openNewest={!result} select={select} />
          <Pagination page={history.data.page} pageSize={history.data.pageSize} total={history.data.total}
            onPageChange={setHistoryPage} />
        </>
      )}
    </section>
  );
}
