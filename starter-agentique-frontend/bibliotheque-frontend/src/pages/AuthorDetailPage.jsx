// Fiche publique d'un auteur : description de son style d'écriture et liste
// de ses livres présents au catalogue (chacun avec sa disponibilité).
//
// Pourquoi publique : comme le catalogue, elle ne contient aucune donnée
// personnelle de lecteur (contrat d'API, GET /api/authors/:id).
// Pourquoi la description est rendue comme texte React (jamais en HTML) : elle
// est saisie par un utilisateur ; une balise éventuelle s'affiche telle quelle
// au lieu d'être interprétée (pas d'injection de script, A03).

import { Link, useParams } from 'react-router-dom';
import { fetchAuthor } from '../api/catalogApi.js';
import { AvailabilityBadge } from '../components/AvailabilityBadge.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { useApiData } from '../hooks/useApiData.js';
import { bookPath } from '../paths.js';

export function AuthorDetailPage() {
  const { id } = useParams();
  const author = useApiData((signal) => fetchAuthor(id, { signal }), [id]);

  if (author.status === 'loading') return <p role="status">Chargement de l'auteur…</p>;
  if (author.status === 'error') {
    return (
      <section>
        <ErrorMessage>
          {author.error.status === 404 ? "Cet auteur n'existe pas ou n'est plus au catalogue." : author.error.message}
        </ErrorMessage>
      </section>
    );
  }

  const { firstName, lastName, writingStyle, books } = author.data;
  return (
    <article className="book-detail author-detail">
      <h1>{`${firstName} ${lastName}`.trim()}</h1>

      <section className="book-summary" aria-labelledby="author-style-title">
        <h2 id="author-style-title">Style d'écriture</h2>
        {/* Message explicite plutôt qu'une rubrique vide quand la description
            n'a pas encore été saisie (writingStyle null). */}
        <p>{writingStyle ?? "Aucune description n'est disponible pour cet auteur."}</p>
      </section>

      <section className="book-summary" aria-labelledby="author-books-title">
        <h2 id="author-books-title">Ouvrages disponibles dans la bibliothèque</h2>
        {books.length === 0 ? (
          <p>Aucun ouvrage de cet auteur n'est actuellement au catalogue.</p>
        ) : (
          <ul className="author-books">
            {books.map((book) => (
              <li key={book.isbn}>
                <Link to={bookPath(book.isbn)}>{book.title}</Link>
                <span className="book-meta">{book.category}</span>
                <AvailabilityBadge available={book.available} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}
