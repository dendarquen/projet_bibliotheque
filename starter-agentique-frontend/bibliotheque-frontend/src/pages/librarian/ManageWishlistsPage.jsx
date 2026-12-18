// Gestion : listes de souhaits de tous les clients (demande du 2026-12-18),
// ordonnées par date et heure d'enregistrement.
//
// Comment : un choix d'ordre (plus récentes ou plus anciennes d'abord), puis
// une carte par liste : date et heure, client (lien vers sa fiche), livres
// dans l'ordre de préférence du client, avec leur disponibilité actuelle.
// Pourquoi l'ordre et la page dans l'adresse (?ordre=…&page=…) : ces valeurs
// ne sont pas sensibles ; le lien « Retour » depuis une fiche client ramène
// ainsi à la même vue. Aucune donnée de client n'y figure.
// Pourquoi l'API reste seule juge : cette page n'est qu'un affichage ; la
// route GET /api/wishlists refuse tout autre rôle que bibliothécaire et ne
// renvoie jamais le numéro national.

import { Link, useSearchParams } from 'react-router-dom';
import { fetchAllWishlists, WISHLIST_ORDERS } from '../../api/wishlistsApi.js';
import { AvailabilityBadge } from '../../components/AvailabilityBadge.jsx';
import { LoadError } from '../../components/LoadError.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { bookPath, librarianClientPath } from '../../paths.js';
import { formatDateTime } from '../../utils/dates.js';

// Valeurs de l'adresse en français, traduites vers celles de l'API.
// Pourquoi une table : une valeur inconnue dans l'adresse (modifiée à la
// main) retombe sur l'ordre par défaut au lieu d'être envoyée telle quelle.
const ORDER_FROM_URL = { recentes: WISHLIST_ORDERS.newest, anciennes: WISHLIST_ORDERS.oldest };

function WishlistCard({ wishlist }) {
  const { client, books } = wishlist;
  return (
    <article className="wish-card">
      <header className="wish-card-header">
        <span className="wish-card-date">{formatDateTime(wishlist.createdAt)}</span>
        <Link to={librarianClientPath(client.id)}>{`${client.firstName} ${client.lastName}`.trim()}</Link>
        <span className="wish-book-meta">{books.length} livre{books.length > 1 ? 's' : ''}</span>
      </header>
      <ol className="wish-saved-books">
        {books.map((book) => (
          <li key={book.isbn}>
            <div className="wish-book">
              <Link to={bookPath(book.isbn)} className="wish-book-title">{book.title}</Link>
              <span className="wish-book-meta">
                {book.authors.length > 0 ? book.authors.join(', ') : 'Auteur inconnu'} · {book.category}
              </span>
            </div>
            <AvailabilityBadge available={book.available} />
          </li>
        ))}
      </ol>
    </article>
  );
}

export function ManageWishlistsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const orderKey = searchParams.get('ordre') === 'anciennes' ? 'anciennes' : 'recentes';
  const order = ORDER_FROM_URL[orderKey];
  const pageParam = Number(searchParams.get('page'));
  const page = Number.isInteger(pageParam) && pageParam >= 1 ? pageParam : 1;
  const wishlists = useApiData((signal) => fetchAllWishlists({ order, page }, { signal }), [order, page]);

  // Changer d'ordre repart de la première page.
  const changeOrder = (value) => setSearchParams(value === 'anciennes' ? { ordre: value } : {});
  const changePage = (next) =>
    setSearchParams({ ...(orderKey === 'anciennes' && { ordre: orderKey }), page: String(next) });

  return (
    <section>
      <h1>Listes de souhaits</h1>
      <p>
        Les listes validées par les clients, avec la date et l'heure de leur enregistrement. Les livres sont dans
        l'ordre de préférence du client ; leur disponibilité est celle d'aujourd'hui.
      </p>
      <div className="form-field">
        <label htmlFor="wishlists-order">Ordre</label>
        <select id="wishlists-order" value={orderKey} onChange={(event) => changeOrder(event.target.value)}>
          <option value="recentes">Plus récentes d'abord</option>
          <option value="anciennes">Plus anciennes d'abord</option>
        </select>
      </div>

      {wishlists.status === 'error' && <LoadError error={wishlists.error} onRetry={wishlists.reload} />}
      {wishlists.status === 'loading' && !wishlists.data && <p role="status">Chargement des listes…</p>}
      {wishlists.data && wishlists.data.total === 0 && <p role="status">Aucune liste de souhaits enregistrée.</p>}
      {wishlists.data && wishlists.data.total > 0 && (
        <>
          <p role="status">{wishlists.data.total} liste(s) de souhaits.</p>
          <ul className="wish-cards">
            {wishlists.data.items.map((wishlist) => (
              <li key={wishlist.id}>
                <WishlistCard wishlist={wishlist} />
              </li>
            ))}
          </ul>
          <Pagination page={wishlists.data.page} pageSize={wishlists.data.pageSize} total={wishlists.data.total}
            onPageChange={changePage} />
        </>
      )}
    </section>
  );
}
