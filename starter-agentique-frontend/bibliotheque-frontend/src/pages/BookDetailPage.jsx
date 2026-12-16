// Détail public d'un livre : auteurs, catégorie, disponibilité des copies et
// résumé.
//
// Pourquoi le résumé est rendu comme texte React (jamais en HTML) : il est
// saisi par un utilisateur ; une balise éventuelle s'affiche telle quelle au
// lieu d'être interprétée (pas d'injection de script, A03).
//
// Pourquoi un même message pour « inexistant » et « retiré » : l'API répond
// 404 dans les deux cas ; un livre retiré n'existe plus pour le public.

import { useParams } from 'react-router-dom';
import { fetchBook } from '../api/catalogApi.js';
import { AvailabilityBadge } from '../components/AvailabilityBadge.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { useApiData } from '../hooks/useApiData.js';

export function formatAuthors(authors) {
  return authors.length > 0
    ? authors.map((author) => `${author.firstName} ${author.lastName}`.trim()).join(', ')
    : 'Auteur inconnu';
}

export function BookDetailPage() {
  const { isbn } = useParams();
  const book = useApiData((signal) => fetchBook(isbn, {}, { signal }), [isbn]);

  if (book.status === 'loading') return <p role="status">Chargement du livre…</p>;
  if (book.status === 'error') {
    return (
      <section>
        <ErrorMessage>
          {book.error.status === 404 ? "Ce livre n'existe pas ou n'est plus au catalogue." : book.error.message}
        </ErrorMessage>
      </section>
    );
  }

  const { title, authors, category, available, availableCopies, totalCopies, summary } = book.data;
  return (
    <article className="book-detail">
      <h1>{title}</h1>
      <dl>
        <dt>Auteur(s)</dt>
        <dd>{formatAuthors(authors)}</dd>
        <dt>Catégorie</dt>
        <dd>{category.name}</dd>
        <dt>ISBN</dt>
        <dd>{book.data.isbn}</dd>
        <dt>Disponibilité</dt>
        <dd>
          <AvailabilityBadge available={available} /> — {availableCopies} exemplaire(s) disponible(s) sur {totalCopies}
        </dd>
      </dl>
      {/* Rubrique absente quand le livre n'a pas de résumé (summary null). */}
      {summary && (
        <section className="book-summary" aria-labelledby="book-summary-title">
          <h2 id="book-summary-title">Résumé</h2>
          <p>{summary}</p>
        </section>
      )}
    </article>
  );
}
