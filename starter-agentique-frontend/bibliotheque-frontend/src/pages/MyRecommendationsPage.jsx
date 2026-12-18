// Espace client : recommandations de lecture par IA (F6, jalon 6).
//
// Comment : affiche le quota (3 demandes sur 24 h glissantes), lance une
// demande sans double envoi, présente les livres proposés en cartes, puis
// l'historique groupé par jour, chaque demande étant repliable.
// Pourquoi le serveur reste seul juge : le bouton désactivé n'est qu'un
// confort ; c'est l'API qui compte les demandes (AB3, AB5).
// Pourquoi tout passe par JSX : titres et justifications viennent de l'API et
// de l'IA ; JSX les échappe, aucun HTML n'est jamais interprété (AB7).

import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchQuota, fetchRecommendationHistory, requestRecommendations } from '../api/recommendationsApi.js';
import { AvailabilityBadge } from '../components/AvailabilityBadge.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { LoadError } from '../components/LoadError.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { useApiData } from '../hooks/useApiData.js';
import { bookPath } from '../paths.js';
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

// Petite carte d'un livre proposé : titre (lien vers la fiche), auteurs,
// catégorie en étiquette, disponibilité, et justification de l'IA si fournie.
// Pourquoi un niveau de titre réglable : la carte est sous un h2 (résultat)
// ou sous un h3 (jour de l'historique) ; la hiérarchie des titres doit rester
// continue pour les lecteurs d'écran.
function RecommendedBook({ book, headingLevel }) {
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
    </article>
  );
}

function RecommendedBooks({ books, headingLevel }) {
  return (
    <ul className="reco-grid">
      {books.map((book) => (
        <li key={book.isbn}>
          <RecommendedBook book={book} headingLevel={headingLevel} />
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
function HistoryEntry({ entry, open }) {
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
        <RecommendedBooks books={entry.books} headingLevel={4} />
      )}
    </details>
  );
}

function RecommendationHistory({ data, openNewest }) {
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
            <HistoryEntry key={entry.id} entry={entry} open={entry.id === newestId} />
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

  const quotaReached = quota.data?.remaining === 0;

  return (
    <section>
      <h1>Mes recommandations</h1>
      <p>
        Des livres du catalogue que vous n'avez pas encore empruntés, proposés par une intelligence artificielle
        d'après les titres et catégories de vos emprunts. Aucune donnée d'identification ne lui est transmise.
      </p>

      <QuotaSummary quota={quota} />
      <button type="button" onClick={handleRequest} disabled={sending || quotaReached}>
        {sending ? 'Demande en cours…' : 'Demander des recommandations'}
      </button>
      {sending && <p role="status">Recherche de recommandations, cela peut prendre quelques secondes…</p>}
      {error && <ErrorMessage>{messageFor(error)}</ErrorMessage>}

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
          <RecommendationHistory data={history.data} openNewest={!result} />
          <Pagination page={history.data.page} pageSize={history.data.pageSize} total={history.data.total}
            onPageChange={setHistoryPage} />
        </>
      )}
    </section>
  );
}
