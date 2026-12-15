// Fiche d'un livre dans une liste.
// Pourquoi uniquement du JSX (jamais de HTML injecté) : titres et noms viennent
// de la base ; React les échappe, donc un titre contenant « <script> » s'affiche
// comme du texte au lieu de s'exécuter (XSS, docs/rules/architecture.md).

import { AvailabilityBadge } from './AvailabilityBadge.jsx';

export function BookCard({ book }) {
  return (
    <article className="book-card">
      <h2 className="book-title">{book.title}</h2>
      <p className="book-meta">
        {book.authors.length > 0 ? book.authors.join(', ') : 'Auteur inconnu'} · {book.category}
      </p>
      <AvailabilityBadge available={book.available} />
    </article>
  );
}
