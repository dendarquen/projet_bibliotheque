// Liste des livres pour le bibliothécaire, livres retirés compris.
//
// Pourquoi inclure les retirés : c'est ici qu'on les retrouve pour les remettre
// en service ; une colonne « État » les distingue (texte, pas seulement couleur).
// Les critères vivent dans l'URL, comme dans le catalogue public.
// Recherche pendant la frappe (SearchField) ; l'URL est remplacée, pas
// empilée : le bouton Précédent ne rejoue pas chaque lettre tapée.
// Liste vide : le message propose la suite (effacer la recherche, ajouter).

import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { fetchBooks } from '../../api/catalogApi.js';
import { AvailabilityBadge } from '../../components/AvailabilityBadge.jsx';
import { LoadError } from '../../components/LoadError.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { SearchField } from '../../components/SearchField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { librarianBookPath, PATHS } from '../../paths.js';

export function ManageBooksPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { state: navigationState } = useLocation();
  const q = searchParams.get('q') ?? '';
  const pageParam = Number(searchParams.get('page'));
  const page = Number.isInteger(pageParam) && pageParam >= 1 ? pageParam : 1;
  const books = useApiData((signal) => fetchBooks({ q, page, includeRetired: true }, { signal }), [q, page]);

  // Pendant la frappe, l'adresse est remplacée ; une recherche voulue
  // (Entrée, Effacer, bouton) devient une étape de l'historique.
  function search(text, { commit = true } = {}) {
    setSearchParams(text ? { q: text } : {}, { replace: !commit });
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
      <div className="catalog-search" role="search">
        <SearchField id="manage-q" label="Titre ou auteur" value={q} onSearch={search} />
      </div>

      {books.status === 'error' && <LoadError error={books.error} onRetry={books.reload} />}
      {books.status === 'loading' && !books.data && <p role="status">Chargement des livres…</p>}
      {books.data && books.data.total === 0 && (
        <div className="empty-state" role="status">
          <p>{q ? `Aucun livre ne correspond à « ${q} ».` : 'Aucun livre au catalogue.'}</p>
          <p className="inline-actions">
            {q && (
              <button type="button" onClick={() => search('')}>
                Afficher tous les livres
              </button>
            )}
            <Link to={PATHS.librarianNewBook}>Ajouter un livre</Link>
          </p>
        </div>
      )}
      {books.data && books.data.total > 0 && (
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
