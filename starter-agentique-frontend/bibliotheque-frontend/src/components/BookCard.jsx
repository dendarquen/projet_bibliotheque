// Fiche d'un livre dans une liste ; le titre mène à la page détail.
// Pourquoi uniquement du JSX (jamais de HTML injecté) : titres et noms viennent
// de la base ; React les échappe, donc un titre contenant « <script> » s'affiche
// comme du texte au lieu de s'exécuter (XSS, docs/rules/architecture.md).

import { Link } from 'react-router-dom';
import { bookPath } from '../paths.js';
import { AvailabilityBadge } from './AvailabilityBadge.jsx';

export function BookCard({ book }) {
  return (
    <article className="book-card">
      <h2 className="book-title">
        <Link to={bookPath(book.isbn)}>{book.title}</Link>
      </h2>
      <p className="book-meta">
        {book.authors.length > 0 ? book.authors.join(', ') : 'Auteur inconnu'} · {book.category}
      </p>
      <AvailabilityBadge available={book.available} />
    </article>
  );
}
