// Écran du catalogue public : recherche, filtre par catégorie, pagination et
// disponibilité (jalon 2 : rendre visibles via l'API les données générées).
//
// Pourquoi les critères vivent dans l'URL (?q=…&category=…&page=…) : une
// recherche peut être mise en favori ou partagée, et le bouton Précédent
// revient à la page de résultats précédente.

import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fetchBooks, fetchCategories } from '../api/catalogApi.js';
import { BookCard } from '../components/BookCard.jsx';
import { CatalogSearchForm } from '../components/CatalogSearchForm.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { Pagination } from '../components/Pagination.jsx';

// Lit les critères depuis l'URL. Pourquoi tolérer une page invalide (?page=abc)
// en revenant à 1 : l'URL est modifiable à la main ; mieux vaut afficher la
// première page qu'une erreur.
function readCriteria(searchParams) {
  const page = Number(searchParams.get('page'));
  return {
    q: searchParams.get('q') ?? '',
    category: searchParams.get('category') ?? '',
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

// Catégories du filtre. Un échec n'empêche pas d'utiliser le catalogue : le
// filtre propose alors seulement « Toutes les catégories ».
function useCategories() {
  const [categories, setCategories] = useState([]);
  useEffect(() => {
    const controller = new AbortController();
    fetchCategories({ signal: controller.signal })
      .then((body) => setCategories(body.items))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return categories;
}

// Résultats pour des critères donnés.
// Pourquoi annuler la requête précédente : si l'utilisateur change vite de
// page, une réponse ancienne arrivée en retard ne doit pas écraser la récente.
function useBookResults({ q, category, page }) {
  const [state, setState] = useState({ status: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    fetchBooks({ q, category, page }, { signal: controller.signal })
      .then((data) => setState({ status: 'ready', data }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ status: 'error', error });
      });
    return () => controller.abort();
  }, [q, category, page]);
  return state;
}

// onReset (facultatif) : proposé quand une recherche ou un filtre ne trouve rien.
function CatalogResults({ results, onPageChange, onReset }) {
  if (results.status === 'loading') return <p role="status">Chargement du catalogue…</p>;
  if (results.status === 'error') return <ErrorMessage>{results.error.message}</ErrorMessage>;

  const { items, page, pageSize, total } = results.data;
  if (total === 0) {
    return (
      <div className="empty-state" role="status">
        <p>Aucun livre ne correspond à votre recherche.</p>
        {onReset && (
          <p>
            <button type="button" onClick={onReset}>
              Afficher tout le catalogue
            </button>
          </p>
        )}
      </div>
    );
  }

  return (
    <>
      <p role="status">{total} livre(s) trouvé(s).</p>
      <ul className="book-list">
        {items.map((book) => (
          <li key={book.isbn}>
            <BookCard book={book} />
          </li>
        ))}
      </ul>
      <Pagination page={page} pageSize={pageSize} total={total} onPageChange={onPageChange} />
    </>
  );
}

export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const criteria = readCriteria(searchParams);
  const categories = useCategories();
  const results = useBookResults(criteria);

  // Pourquoi n'écrire que les critères non vides : des URL courtes et lisibles,
  // et jamais de paramètre vide que l'API refuserait.
  // replace : pendant la frappe, l'adresse est remplacée au lieu d'empiler une
  // étape d'historique par pause de frappe.
  function updateUrl({ q, category, page }, { replace = false } = {}) {
    const next = {};
    if (q.trim()) next.q = q.trim();
    if (category) next.category = category;
    if (page > 1) next.page = String(page);
    setSearchParams(next, { replace });
  }

  return (
    <section>
      <h1>Catalogue</h1>
      <CatalogSearchForm
        initialQuery={criteria.q}
        initialCategory={criteria.category}
        categories={categories}
        // Une nouvelle recherche repart de la page 1.
        onSearch={({ q, category }, { commit = true } = {}) => updateUrl({ q, category, page: 1 }, { replace: !commit })}
      />
      <CatalogResults
        results={results}
        onPageChange={(page) => updateUrl({ ...criteria, page })}
        onReset={criteria.q || criteria.category ? () => updateUrl({ q: '', category: '', page: 1 }) : undefined}
      />
    </section>
  );
}
