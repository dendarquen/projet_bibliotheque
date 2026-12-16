// Liste des livres pour le bibliothécaire, livres retirés compris.
//
// Pourquoi inclure les retirés : c'est ici qu'on les retrouve pour les remettre
// en service ; une colonne « État » les distingue (texte, pas seulement couleur).
// Les critères vivent dans l'URL, comme dans le catalogue public.

import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { fetchBooks } from '../../api/catalogApi.js';
import { AvailabilityBadge } from '../../components/AvailabilityBadge.jsx';
import { LoadError } from '../../components/LoadError.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { librarianBookPath, PATHS } from '../../paths.js';

export function ManageBooksPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { state: navigationState } = useLocation();
  const q = searchParams.get('q') ?? '';
  const pageParam = Number(searchParams.get('page'));
  const page = Number.isInteger(pageParam) && pageParam >= 1 ? pageParam : 1;
  const books = useApiData((signal) => fetchBooks({ q, page, includeRetired: true }, { signal }), [q, page]);

  function search(event) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    setSearchParams(text ? { q: text } : {});
  }

  return (
    <section>
      <h1>Livres</h1>
      {/* Message laissé par l'écran précédent (ex. « Livre supprimé. »). */}
      {navigationState?.notice && <p role="status" className="notice">{navigationState.notice}</p>}
      <p>
        {/* « button-link » : présentation de bouton pour l'action principale de la page (style seulement). */}
        <Link to={PATHS.librarianNewBook} className="button-link">Ajouter un livre</Link>
      </p>
      <form className="catalog-search" role="search" onSubmit={search} key={q}>
        <label htmlFor="manage-q">Titre ou auteur</label>
        <input id="manage-q" name="q" type="search" maxLength={100} defaultValue={q} />
        <button type="submit">Rechercher</button>
      </form>

      {books.status === 'error' && <LoadError error={books.error} onRetry={books.reload} />}
      {books.status === 'loading' && !books.data && <p role="status">Chargement des livres…</p>}
      {books.data && (
        <>
          <table className="data-table">
            <caption>{books.data.total} livre(s)</caption>
            <thead>
              <tr>
                <th scope="col">Titre</th>
                <th scope="col">ISBN</th>
                <th scope="col">Catégorie</th>
                <th scope="col">Disponibilité</th>
                <th scope="col">État</th>
              </tr>
            </thead>
            <tbody>
              {books.data.items.map((book) => (
                <tr key={book.isbn}>
                  <td>
                    <Link to={librarianBookPath(book.isbn)}>{book.title}</Link>
                  </td>
                  <td>{book.isbn}</td>
                  <td>{book.category}</td>
                  <td>
                    <AvailabilityBadge available={book.available} />
                  </td>
                  <td>{book.retired ? 'Retiré' : 'En service'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination
            page={books.data.page}
            pageSize={books.data.pageSize}
            total={books.data.total}
            onPageChange={(next) => setSearchParams({ ...(q && { q }), page: String(next) })}
          />
        </>
      )}
    </section>
  );
}
