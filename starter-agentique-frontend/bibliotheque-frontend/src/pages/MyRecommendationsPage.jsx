// Espace client : recommandations de lecture par IA (F6, jalon 6).
//
// Comment : affiche le quota (3 demandes sur 24 h glissantes), lance une
// demande sans double envoi, présente les livres proposés puis l'historique.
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
import { bookPath, PATHS } from '../paths.js';
import { formatDateTime } from '../utils/dates.js';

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

function BookLine({ book }) {
  return (
    <>
      <Link to={bookPath(book.isbn)}>{book.title}</Link>
      {book.authors.length > 0 && ` — ${book.authors.join(', ')}`} ({book.category}){' '}
      <AvailabilityBadge available={book.available} />
    </>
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
        <Link to={PATHS.clientHome}>Retour à mon espace</Link>
      </p>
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
          <ul className="recommendation-list">
            {result.books.map((book) => (
              <li key={book.isbn}>
                <BookLine book={book} />
                {book.reason && <p className="recommendation-reason">{book.reason}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <h2>Historique de mes demandes</h2>
      {history.status === 'error' && <LoadError error={history.error} onRetry={history.reload} />}
      {history.status === 'loading' && !history.data && <p role="status">Chargement de l'historique…</p>}
      {history.data && history.data.total === 0 && <p>Aucune demande pour l'instant.</p>}
      {history.data && history.data.total > 0 && (
        <>
          <ol className="recommendation-history">
            {history.data.items.map((entry) => (
              <li key={entry.id}>
                <h3>
                  Demande du {formatDateTime(entry.createdAt)} (n° {entry.attempt} sur 3 en 24 heures)
                </h3>
                {entry.books.length === 0 ? (
                  <p>Aucune proposition : le service était indisponible lors de cette demande.</p>
                ) : (
                  <ul>
                    {entry.books.map((book) => (
                      <li key={book.isbn}>
                        <BookLine book={book} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
          <Pagination page={history.data.page} pageSize={history.data.pageSize} total={history.data.total}
            onPageChange={setHistoryPage} />
        </>
      )}
    </section>
  );
}
