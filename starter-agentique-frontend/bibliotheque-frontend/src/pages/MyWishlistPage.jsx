// Espace client : composer et valider une liste de souhaits (demande du
// 2026-12-18), puis retrouver les listes déjà enregistrées.
//
// Comment : à gauche, la recherche dans le catalogue ; seul un livre
// disponible a un bouton « Ajouter ». À droite, la liste en cours : ordre
// modifiable (Monter / Descendre), retrait, puis « Valider ma liste ». Dessous,
// les listes enregistrées, de la plus récente à la plus ancienne.
// Pourquoi la liste en cours vit SEULEMENT dans la mémoire de la page (état
// React) : docs/rules/security.md interdit de stocker des données dans le
// navigateur (localStorage, sessionStorage…) ; rien n'existe ailleurs tant que
// le client n'a pas validé. En contrepartie, quitter la page la perd : un
// avertissement le rappelle (useUnsavedChangesGuard).
// Pourquoi le serveur reste seul juge : le bouton « Ajouter » absent sur un
// livre indisponible n'est qu'un confort ; l'API revérifie chaque livre à la
// validation (un exemplaire a pu sortir entre-temps) et compte les listes.
// Pourquoi tout passe par JSX : titres et noms viennent de l'API ; JSX les
// échappe, aucun HTML n'est jamais interprété.

import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchBooks } from '../api/catalogApi.js';
import {
  createWishlist,
  fetchMyWishlists,
  MAX_BOOKS_PER_WISHLIST,
  WISHLIST_DAILY_LIMIT,
} from '../api/wishlistsApi.js';
import { AvailabilityBadge } from '../components/AvailabilityBadge.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { LoadError } from '../components/LoadError.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { SearchField } from '../components/SearchField.jsx';
import { SuccessPanel } from '../components/SuccessPanel.jsx';
import { WishOutcome } from '../components/WishOutcome.jsx';
import { useApiData } from '../hooks/useApiData.js';
import { useUnsavedChangesGuard } from '../hooks/useUnsavedChangesGuard.js';
import { bookPath, PATHS } from '../paths.js';
import { formatDateTime } from '../utils/dates.js';

const SEARCH_PAGE_SIZE = 8;

const authorsOf = (book) => (book.authors.length > 0 ? book.authors.join(', ') : 'Auteur inconnu');
const booksCount = (count) => `${count} livre${count > 1 ? 's' : ''}`;

// Message par code d'erreur du contrat (le code est contractuel, pas le texte).
function messageFor(error) {
  switch (error.code) {
    case 'QUOTA_EXCEEDED':
      return error.details?.nextAvailableAt
        ? `Vous avez atteint la limite de ${WISHLIST_DAILY_LIMIT} listes sur 24 heures. Prochaine validation possible le ${formatDateTime(error.details.nextAvailableAt)}. Votre liste en cours est conservée sur cette page.`
        : `Vous avez atteint la limite de ${WISHLIST_DAILY_LIMIT} listes sur 24 heures. Merci de patienter.`;
    case 'VALIDATION_ERROR':
      return 'Certains livres ne sont plus disponibles (empruntés ou retirés entre-temps). Retirez-les de la liste, puis validez à nouveau.';
    default:
      return error.message;
  }
}

// ISBN refusés par le serveur : les champs « isbns.N » désignent la position
// du livre dans la liste ENVOYÉE (pas dans la liste affichée, qui a pu changer).
function refusedIsbns(error, sentIsbns) {
  if (error.code !== 'VALIDATION_ERROR' || !error.fields) return new Set();
  const refused = new Set();
  for (const key of Object.keys(error.fields)) {
    const match = /^isbns\.(\d+)$/.exec(key);
    if (match && sentIsbns[Number(match[1])]) refused.add(sentIsbns[Number(match[1])]);
  }
  return refused;
}

// Résultats de recherche : un livre par ligne ; « Ajouter » seulement s'il est
// disponible et pas déjà dans la liste.
function SearchResults({ books, draftIsbns, full, onAdd }) {
  return (
    <ul className="wish-results">
      {books.map((book) => {
        const inDraft = draftIsbns.has(book.isbn);
        return (
          <li key={book.isbn}>
            <div className="wish-book">
              <Link to={bookPath(book.isbn)} className="wish-book-title">{book.title}</Link>
              <span className="wish-book-meta">{authorsOf(book)} · {book.category}</span>
            </div>
            <AvailabilityBadge available={book.available} />
            {book.available && !inDraft && (
              <button type="button" onClick={() => onAdd(book)} disabled={full}
                aria-label={`Ajouter « ${book.title} » à ma liste`}>
                Ajouter
              </button>
            )}
            {inDraft && <span className="wish-in-list">Dans ma liste</span>}
          </li>
        );
      })}
    </ul>
  );
}

// Liste en cours, numérotée : la position est l'ordre de préférence envoyé.
function DraftList({ draft, refused, onMove, onRemove }) {
  return (
    <ol className="wish-draft">
      {draft.map((book, index) => (
        <li key={book.isbn} className={refused.has(book.isbn) ? 'wish-draft-refused' : undefined}>
          <div className="wish-book">
            <span className="wish-book-title">{book.title}</span>
            <span className="wish-book-meta">{authorsOf(book)}</span>
            {refused.has(book.isbn) && <span className="field-error">Ce livre n'est plus disponible.</span>}
          </div>
          <div className="wish-draft-actions">
            <button type="button" onClick={() => onMove(index, -1)} disabled={index === 0}
              aria-label={`Monter « ${book.title} »`}>
              Monter
            </button>
            <button type="button" onClick={() => onMove(index, 1)} disabled={index === draft.length - 1}
              aria-label={`Descendre « ${book.title} »`}>
              Descendre
            </button>
            <button type="button" className="danger" onClick={() => onRemove(book.isbn)}
              aria-label={`Retirer « ${book.title} » de ma liste`}>
              Retirer
            </button>
          </div>
        </li>
      ))}
    </ol>
  );
}

// Une liste enregistrée, repliable (élément natif <details> : clavier et
// lecteurs d'écran sans code). Les livres gardent l'ordre du client.
// En attente : la disponibilité d'aujourd'hui ; une fois la liste actée par la
// bibliothèque (premier arrivé, premier servi), le résultat de chaque livre :
// exemplaire réservé (et jusqu'à quand) ou non disponible.
function SavedWishlist({ wishlist, open }) {
  const processed = Boolean(wishlist.processedAt);
  return (
    <details className="reco-entry" open={open}>
      <summary>
        <span className="reco-entry-time">{formatDateTime(wishlist.createdAt)}</span>
        <span className="reco-entry-count">{booksCount(wishlist.books.length)}</span>
        <span className={`wish-state ${processed ? 'wish-state-done' : 'wish-state-waiting'}`}>
          {processed ? `Traitée le ${formatDateTime(wishlist.processedAt)}` : 'En attente de traitement'}
        </span>
      </summary>
      <ol className="wish-saved-books">
        {wishlist.books.map((book) => (
          <li key={book.isbn}>
            <div className="wish-book">
              <Link to={bookPath(book.isbn)} className="wish-book-title">{book.title}</Link>
              <span className="wish-book-meta">{authorsOf(book)} · {book.category}</span>
              <WishOutcome book={book} forClient />
            </div>
            {!processed && <AvailabilityBadge available={book.available} />}
          </li>
        ))}
      </ol>
    </details>
  );
}

export function MyWishlistPage() {
  const [search, setSearch] = useState({ q: '', page: 1 });
  const results = useApiData(
    (signal) => fetchBooks({ q: search.q, page: search.page, pageSize: SEARCH_PAGE_SIZE }, { signal }),
    [search.q, search.page],
  );
  const [historyPage, setHistoryPage] = useState(1);
  const history = useApiData((signal) => fetchMyWishlists({ page: historyPage }, { signal }), [historyPage]);

  // Livres choisis : { isbn, title, authors, category }, dans l'ordre voulu.
  const [draft, setDraft] = useState([]);
  const [refused, setRefused] = useState(new Set());
  const [announce, setAnnounce] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(null);
  // Pourquoi un ref en plus de l'état : deux clics très rapides arrivent avant
  // que React ait réaffiché le bouton désactivé ; le ref bloque le second.
  const inFlight = useRef(false);

  useUnsavedChangesGuard(draft.length > 0);

  const draftIsbns = new Set(draft.map((book) => book.isbn));
  const full = draft.length >= MAX_BOOKS_PER_WISHLIST;

  function add(book) {
    if (full || draftIsbns.has(book.isbn)) return;
    const { isbn, title, authors, category } = book;
    setDraft((current) => [...current, { isbn, title, authors, category }]);
    setSaved(null);
    // Annonce pour les lecteurs d'écran (et repère visuel sur mobile, où la
    // liste est affichée sous les résultats).
    setAnnounce(`« ${title} » ajouté à votre liste (${draft.length + 1} sur ${MAX_BOOKS_PER_WISHLIST}).`);
  }

  function move(index, step) {
    setDraft((current) => {
      const next = [...current];
      const [book] = next.splice(index, 1);
      next.splice(index + step, 0, book);
      return next;
    });
  }

  function remove(isbn) {
    const book = draft.find((item) => item.isbn === isbn);
    setDraft((current) => current.filter((item) => item.isbn !== isbn));
    setRefused((current) => {
      const next = new Set(current);
      next.delete(isbn);
      return next;
    });
    if (book) setAnnounce(`« ${book.title} » retiré de votre liste.`);
  }

  async function validate() {
    if (inFlight.current || draft.length === 0) return;
    inFlight.current = true;
    setSending(true);
    setError(null);
    setAnnounce('');
    const sentIsbns = draft.map((book) => book.isbn);
    try {
      const { wishlist } = await createWishlist(sentIsbns);
      setDraft([]);
      setRefused(new Set());
      setSaved(wishlist);
      setHistoryPage(1);
      history.reload();
      // La disponibilité affichée dans la recherche a pu changer.
      results.reload();
    } catch (requestError) {
      setError(requestError);
      setRefused(refusedIsbns(requestError, sentIsbns));
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return (
    <section>
      <h1>Ma liste de souhaits</h1>
      <p>
        Choisissez dans le catalogue les livres disponibles que vous aimeriez emprunter, classez-les par ordre de
        préférence, puis validez : votre liste est alors enregistrée, avec sa date et son heure. Jusqu'à{' '}
        {MAX_BOOKS_PER_WISHLIST} livres par liste et {WISHLIST_DAILY_LIMIT} listes par période de 24 heures.
      </p>

      {saved && (
        <SuccessPanel
          id="wishlist-saved-title"
          title="Liste de souhaits enregistrée"
          actions={[
            { label: 'Composer une nouvelle liste', onClick: () => setSaved(null) },
            { label: 'Retour à mon espace', to: PATHS.clientHome },
          ]}
        >
          <p>
            Enregistrée le {formatDateTime(saved.createdAt)} : {booksCount(saved.books.length)}. Vous la retrouvez
            ci-dessous, dans « Mes listes enregistrées ».
          </p>
        </SuccessPanel>
      )}

      {!saved && (
        <div className="wish-composer">
          <section aria-labelledby="wish-search-title" className="wish-panel">
            <h2 id="wish-search-title">Choisir des livres</h2>
            <div className="catalog-search" role="search">
              <SearchField id="wish-q" label="Titre ou auteur" value={search.q}
                onSearch={(text) => setSearch({ q: text, page: 1 })} clearLabel="Tout afficher" />
            </div>
            {results.status === 'error' && <LoadError error={results.error} onRetry={results.reload} />}
            {results.status === 'loading' && !results.data && <p role="status">Chargement du catalogue…</p>}
            {results.data && results.data.total === 0 && (
              <p role="status">{search.q ? `Aucun livre ne correspond à « ${search.q} ».` : 'Le catalogue est vide.'}</p>
            )}
            {results.data && results.data.total > 0 && (
              <>
                <SearchResults books={results.data.items} draftIsbns={draftIsbns} full={full} onAdd={add} />
                {full && <p className="form-note">Votre liste est complète ({MAX_BOOKS_PER_WISHLIST} livres).</p>}
                <Pagination label="Pages du catalogue" page={results.data.page} pageSize={results.data.pageSize}
                  total={results.data.total} onPageChange={(page) => setSearch((current) => ({ ...current, page }))} />
              </>
            )}
          </section>

          <section aria-labelledby="wish-draft-title" className="wish-panel wish-draft-panel">
            <h2 id="wish-draft-title">
              Ma liste en cours <span className="wish-counter">({draft.length} sur {MAX_BOOKS_PER_WISHLIST})</span>
            </h2>
            {/* Toujours présent (même vide) : une zone « status » doit exister
                AVANT son message pour que les lecteurs d'écran l'annoncent. */}
            <p role="status" className="wish-announce">{announce}</p>
            {draft.length === 0 ? (
              <p className="form-note">Aucun livre pour l'instant : utilisez « Ajouter » dans les résultats.</p>
            ) : (
              <DraftList draft={draft} refused={refused} onMove={move} onRemove={remove} />
            )}
            {error && <ErrorMessage>{messageFor(error)}</ErrorMessage>}
            <button type="button" className="button-primary" onClick={validate} disabled={sending || draft.length === 0}>
              {sending ? 'Enregistrement…' : 'Valider ma liste'}
            </button>
            <p className="form-note">
              La liste n'est enregistrée qu'à la validation : si vous quittez la page avant, elle est perdue.
            </p>
          </section>
        </div>
      )}

      <h2>Mes listes enregistrées</h2>
      {history.status === 'error' && <LoadError error={history.error} onRetry={history.reload} />}
      {history.status === 'loading' && !history.data && <p role="status">Chargement de vos listes…</p>}
      {history.data && history.data.total === 0 && <p>Aucune liste enregistrée pour l'instant.</p>}
      {history.data && history.data.total > 0 && (
        <>
          <p className="form-note">
            Cliquez sur une liste pour l'ouvrir ou la refermer. La bibliothèque traite les listes dans leur ordre
            d'arrivée : un livre disponible à ce moment-là vous est réservé 7 jours, à retirer au guichet.
          </p>
          <div className="wish-history">
            {history.data.items.map((wishlist, index) => (
              <SavedWishlist key={wishlist.id} wishlist={wishlist} open={history.data.page === 1 && index === 0} />
            ))}
          </div>
          <Pagination label="Pages de mes listes" page={history.data.page} pageSize={history.data.pageSize}
            total={history.data.total} onPageChange={setHistoryPage} />
        </>
      )}
    </section>
  );
}
