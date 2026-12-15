// Choix des auteurs d'un livre : recherche, ajout, retrait.
//
// Pourquoi une recherche plutôt qu'une liste déroulante de tous les auteurs :
// le nombre d'auteurs grandit sans limite ; l'API pagine (100 au plus).
// Pourquoi des boutons « type=button » et pas un formulaire : ce composant vit
// DANS le formulaire du livre, et HTML interdit un formulaire dans un autre.

import { useState } from 'react';
import { fetchAuthors } from '../../api/catalogApi.js';
import { FieldError } from '../../components/FormField.jsx';

const fullName = (author) => `${author.firstName} ${author.lastName}`.trim();

export function AuthorPicker({ selected, onChange, error }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [searchError, setSearchError] = useState(null);

  async function search() {
    setSearchError(null);
    try {
      setResults((await fetchAuthors({ q: query, pageSize: 10 })).items);
    } catch (caught) {
      setSearchError(caught.message);
    }
  }

  const selectedIds = new Set(selected.map((author) => author.id));

  return (
    <fieldset className="author-picker">
      <legend>Auteurs</legend>
      {selected.length === 0 ? (
        <p>Aucun auteur.</p>
      ) : (
        <ul>
          {selected.map((author) => (
            <li key={author.id}>
              {fullName(author)}{' '}
              <button type="button" onClick={() => onChange(selected.filter((item) => item.id !== author.id))}>
                Retirer {fullName(author)}
              </button>
            </li>
          ))}
        </ul>
      )}
      <FieldError id="book-authors" error={error} />

      <label htmlFor="author-search">Rechercher un auteur</label>
      <input
        id="author-search"
        type="search"
        maxLength={100}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        // Entrée lance la recherche au lieu d'envoyer le formulaire du livre.
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            search();
          }
        }}
      />
      <button type="button" onClick={search}>
        Chercher
      </button>
      {searchError && <p className="field-error">{searchError}</p>}
      {results && (
        <ul aria-label="Résultats de la recherche d'auteurs">
          {results.length === 0 && <li>Aucun auteur trouvé.</li>}
          {results.map((author) => (
            <li key={author.id}>
              {fullName(author)}{' '}
              <button
                type="button"
                disabled={selectedIds.has(author.id)}
                onClick={() => onChange([...selected, author])}
              >
                Ajouter {fullName(author)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
