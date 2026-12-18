// Gestion : listes de souhaits des clients et réservations (demandes du
// 2026-12-18).
//
// Comment : trois onglets.
//   - « À traiter » : les listes en attente, de la plus ancienne à la plus
//     récente ; seule la première (premier arrivé, premier servi) a le bouton
//     « Acter cette liste ». Acter réserve 7 jours, livre par livre, le premier
//     exemplaire libre ; sinon le livre est « non honoré ».
//   - « Traitées » : les listes actées et leur résultat, ordre au choix.
//   - « Réservations en cours » : à préparer au guichet ; « Marquer comme
//     emprunté » transforme la réservation en emprunt officiel (livre par
//     livre, daté du jour par le serveur) ; annulables.
// Pourquoi l'onglet, l'ordre et la page dans l'adresse : ces valeurs ne sont
// pas sensibles ; le lien « Retour » depuis une fiche client ramène à la même
// vue. Aucune donnée de client n'y figure.
// Pourquoi l'API reste seule juge : le bouton n'apparaît que sur la tête de
// file, mais c'est le serveur qui refuse (409) une liste prise hors de son
// tour, et qui choisit les exemplaires ; l'écran affiche son verdict.

import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  borrowReservation,
  cancelReservation,
  fetchAllWishlists,
  fetchReservations,
  processWishlist,
  WISHLIST_ORDERS,
  WISHLIST_STATUSES,
} from '../../api/wishlistsApi.js';
import { AvailabilityBadge } from '../../components/AvailabilityBadge.jsx';
import { ConfirmButton } from '../../components/ConfirmButton.jsx';
import { ErrorMessage } from '../../components/ErrorMessage.jsx';
import { LoadError } from '../../components/LoadError.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { WishOutcome } from '../../components/WishOutcome.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { bookPath, librarianClientPath, PATHS } from '../../paths.js';
import { formatDateTime } from '../../utils/dates.js';

// Onglets : valeur dans l'adresse (français) → libellé. Une valeur inconnue
// (adresse modifiée à la main) retombe sur « À traiter ».
const TABS = [
  { key: 'a-traiter', label: 'À traiter' },
  { key: 'traitees', label: 'Traitées' },
  { key: 'reservations', label: 'Réservations en cours' },
];
const TAB_KEYS = new Set(TABS.map((tab) => tab.key));

const fullName = (client) => `${client.firstName} ${client.lastName}`.trim();
const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;

function WishlistCard({ wishlist, action }) {
  const { client, books } = wishlist;
  return (
    <article className={`wish-card${wishlist.isNext ? ' wish-card-next' : ''}`}>
      <header className="wish-card-header">
        <span className="wish-card-date">{formatDateTime(wishlist.createdAt)}</span>
        <Link to={librarianClientPath(client.id)}>{fullName(client)}</Link>
        <span className="wish-book-meta">{plural(books.length, 'livre')}</span>
        {wishlist.processedAt && (
          <span className="wish-book-meta">Actée le {formatDateTime(wishlist.processedAt)}</span>
        )}
      </header>
      <ol className="wish-saved-books">
        {books.map((book) => (
          <li key={book.isbn}>
            <div className="wish-book">
              <Link to={bookPath(book.isbn)} className="wish-book-title">{book.title}</Link>
              <span className="wish-book-meta">
                {book.authors.length > 0 ? book.authors.join(', ') : 'Auteur inconnu'} · {book.category}
              </span>
              <WishOutcome book={book} />
            </div>
            {/* En attente : la disponibilité d'aujourd'hui aide à prévoir le
                résultat ; une fois actée, c'est le résultat qui compte. */}
            {!wishlist.processedAt && <AvailabilityBadge available={book.available} />}
          </li>
        ))}
      </ol>
      {action}
    </article>
  );
}

// Résumé du traitement qui vient d'avoir lieu (zone « status » : annoncé).
function processedSummary(wishlist) {
  const reserved = wishlist.books.filter((book) => book.outcome === 'reserved').length;
  const refused = wishlist.books.length - reserved;
  return `Liste de ${fullName(wishlist.client)} actée : ${plural(reserved, 'livre')} réservé${reserved > 1 ? 's' : ''}`
    + `, ${refused} non honoré${refused > 1 ? 's' : ''}.`;
}

function PendingTab({ page, onPageChange }) {
  const lists = useApiData(
    (signal) => fetchAllWishlists({ status: WISHLIST_STATUSES.pending, order: WISHLIST_ORDERS.oldest, page }, { signal }),
    [page],
  );
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState('');
  const [error, setError] = useState(null);

  async function act(wishlist) {
    if (sending) return;
    setSending(true);
    setError(null);
    setDone('');
    try {
      const { wishlist: processed } = await processWishlist(wishlist.id);
      setDone(processedSummary(processed));
    } catch (requestError) {
      // 409 : liste prise hors de son tour, ou déjà actée par un collègue ;
      // la file relue ci-dessous montre l'état réel.
      setError(requestError);
    } finally {
      setSending(false);
      lists.reload();
    }
  }

  return (
    <>
      <p>
        Les listes s'actent dans leur ordre d'arrivée : seule la plus ancienne peut être actée. Chaque livre reçoit,
        s'il en reste un, un exemplaire réservé 7 jours pour le client ; sinon il est « non honoré ».
      </p>
      <p role="status" className="wish-announce">{done}</p>
      {error && <ErrorMessage>{error.message}</ErrorMessage>}
      {lists.status === 'error' && <LoadError error={lists.error} onRetry={lists.reload} />}
      {lists.status === 'loading' && !lists.data && <p role="status">Chargement des listes…</p>}
      {lists.data && lists.data.total === 0 && <p>Aucune liste en attente.</p>}
      {lists.data && lists.data.total > 0 && (
        <>
          <p>{plural(lists.data.total, 'liste')} en attente.</p>
          <ul className="wish-cards">
            {lists.data.items.map((wishlist) => (
              <li key={wishlist.id}>
                <WishlistCard
                  wishlist={wishlist}
                  action={wishlist.isNext && (
                    <p className="wish-card-action">
                      <button type="button" className="button-primary" disabled={sending} onClick={() => act(wishlist)}>
                        {sending ? 'Traitement…' : 'Acter cette liste'}
                      </button>
                      <span className="wish-book-meta">Prochaine liste à traiter.</span>
                    </p>
                  )}
                />
              </li>
            ))}
          </ul>
          <Pagination page={lists.data.page} pageSize={lists.data.pageSize} total={lists.data.total}
            onPageChange={onPageChange} />
        </>
      )}
    </>
  );
}

function ProcessedTab({ page, orderKey, onOrderChange, onPageChange }) {
  const order = orderKey === 'anciennes' ? WISHLIST_ORDERS.oldest : WISHLIST_ORDERS.newest;
  const lists = useApiData(
    (signal) => fetchAllWishlists({ status: WISHLIST_STATUSES.processed, order, page }, { signal }),
    [order, page],
  );
  return (
    <>
      <div className="form-field">
        <label htmlFor="wishlists-order">Ordre</label>
        <select id="wishlists-order" value={orderKey} onChange={(event) => onOrderChange(event.target.value)}>
          <option value="recentes">Plus récentes d'abord</option>
          <option value="anciennes">Plus anciennes d'abord</option>
        </select>
      </div>
      {lists.status === 'error' && <LoadError error={lists.error} onRetry={lists.reload} />}
      {lists.status === 'loading' && !lists.data && <p role="status">Chargement des listes…</p>}
      {lists.data && lists.data.total === 0 && <p>Aucune liste actée pour l'instant.</p>}
      {lists.data && lists.data.total > 0 && (
        <>
          <p>{plural(lists.data.total, 'liste')} actée{lists.data.total > 1 ? 's' : ''}.</p>
          <ul className="wish-cards">
            {lists.data.items.map((wishlist) => (
              <li key={wishlist.id}>
                <WishlistCard wishlist={wishlist} />
              </li>
            ))}
          </ul>
          <Pagination page={lists.data.page} pageSize={lists.data.pageSize} total={lists.data.total}
            onPageChange={onPageChange} />
        </>
      )}
    </>
  );
}

function ReservationsTab({ page, onPageChange }) {
  const reservations = useApiData((signal) => fetchReservations({ page }, { signal }), [page]);
  const [error, setError] = useState(null);
  const [done, setDone] = useState('');

  // Pourquoi relire la liste même en cas d'échec : une réservation refusée
  // (expirée, déjà remise par un collègue) disparaît alors de l'écran.
  async function run(action, message) {
    setError(null);
    setDone('');
    try {
      const result = await action();
      setDone(message(result));
    } catch (requestError) {
      setError(requestError);
    } finally {
      reservations.reload();
    }
  }

  const borrow = (reservation) =>
    run(() => borrowReservation(reservation.id), (line) =>
      `Emprunt ${line.number} enregistré : « ${line.title} », exemplaire n° ${line.copyNumber}, pour ${fullName(line.client)}.`);
  const cancel = (reservation) =>
    run(() => cancelReservation(reservation.id), () =>
      `Réservation de « ${reservation.title} » pour ${fullName(reservation.client)} annulée.`);

  return (
    <>
      <p>
        Quand le client vient chercher un livre réservé, cliquez sur « Marquer comme emprunté » : l'emprunt est
        enregistré à la date d'aujourd'hui, pour ce client et cet exemplaire. Il apparaît ensuite dans les{' '}
        <Link to={PATHS.librarianLoans}>emprunts</Link>. Une réservation non retirée se libère d'elle-même à son
        échéance.
      </p>
      <p role="status" className="wish-announce">{done}</p>
      {error && <ErrorMessage>{error.message}</ErrorMessage>}
      {reservations.status === 'error' && <LoadError error={reservations.error} onRetry={reservations.reload} />}
      {reservations.status === 'loading' && !reservations.data && <p role="status">Chargement des réservations…</p>}
      {reservations.data && reservations.data.total === 0 && <p>Aucune réservation en cours.</p>}
      {reservations.data && reservations.data.total > 0 && (
        <>
          <table className="data-table wish-reservations">
            <caption>{plural(reservations.data.total, 'réservation')} en cours, échéance la plus proche d'abord</caption>
            <thead>
              <tr>
                <th scope="col">Client</th>
                <th scope="col">Livre</th>
                <th scope="col">Exemplaire</th>
                <th scope="col">Réservé jusqu'au</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {reservations.data.items.map((reservation) => (
                <tr key={reservation.id}>
                  <td data-label="Client"><Link to={librarianClientPath(reservation.client.id)}>{fullName(reservation.client)}</Link></td>
                  <td data-label="Livre">{reservation.title}</td>
                  <td data-label="Exemplaire">n° {reservation.copyNumber}</td>
                  <td data-label="Réservé jusqu'au">{formatDateTime(reservation.expiresAt)}</td>
                  <td className="inline-actions wish-reservation-actions">
                    <ConfirmButton variant="primary" label="Marquer comme emprunté" confirmLabel="Confirmer l'emprunt"
                      accessibleName={`Marquer comme emprunté : « ${reservation.title} » pour ${fullName(reservation.client)}`}
                      onConfirm={() => borrow(reservation)} />
                    <ConfirmButton label="Annuler la réservation" confirmLabel="Confirmer l'annulation"
                      accessibleName={`Annuler la réservation : « ${reservation.title} » pour ${fullName(reservation.client)}`}
                      onConfirm={() => cancel(reservation)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={reservations.data.page} pageSize={reservations.data.pageSize}
            total={reservations.data.total} onPageChange={onPageChange} />
        </>
      )}
    </>
  );
}

export function ManageWishlistsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('onglet');
  const tab = TAB_KEYS.has(tabParam) ? tabParam : 'a-traiter';
  const orderKey = searchParams.get('ordre') === 'anciennes' ? 'anciennes' : 'recentes';
  const pageParam = Number(searchParams.get('page'));
  const page = Number.isInteger(pageParam) && pageParam >= 1 ? pageParam : 1;

  // Adresse reconstruite à partir des seules valeurs connues (rien d'autre
  // n'est recopié depuis l'adresse reçue).
  function go({ tab: nextTab = tab, order = orderKey, page: nextPage = 1 }) {
    setSearchParams({
      ...(nextTab !== 'a-traiter' && { onglet: nextTab }),
      ...(nextTab === 'traitees' && order === 'anciennes' && { ordre: order }),
      ...(nextPage > 1 && { page: String(nextPage) }),
    });
  }

  return (
    <section>
      <h1>Listes de souhaits</h1>
      <p>
        Les listes validées par les clients, avec la date et l'heure de leur enregistrement. Les livres sont dans
        l'ordre de préférence du client.
      </p>
      <div className="wish-tabs" role="group" aria-label="Affichage">
        {TABS.map((item) => (
          <button key={item.key} type="button" aria-pressed={tab === item.key}
            onClick={() => go({ tab: item.key, order: 'recentes' })}>
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'a-traiter' && <PendingTab page={page} onPageChange={(next) => go({ page: next })} />}
      {tab === 'traitees' && (
        <ProcessedTab page={page} orderKey={orderKey} onOrderChange={(order) => go({ order })}
          onPageChange={(next) => go({ page: next })} />
      )}
      {tab === 'reservations' && <ReservationsTab page={page} onPageChange={(next) => go({ page: next })} />}
    </section>
  );
}
