// Choix des auteurs d'un livre : liste déroulante des auteurs existants,
// création d'un nouvel auteur dans la foulée, retrait.
//
// Comment : tous les auteurs sont chargés au montage (pages de 100, le maximum
// de l'API) pour remplir la liste ; « Ajouter l'auteur » ajoute celui choisi,
// plusieurs auteurs sont possibles. « Créer et ajouter » enregistre tout de
// suite le nouvel auteur (POST /api/authors) puis l'ajoute au livre.
// Pourquoi une liste déroulante simple + bouton, et pas <select multiple> : la
// sélection multiple (Ctrl+clic) est peu pratique et mal annoncée par les
// lecteurs d'écran ; ici chaque ajout est une action claire.
// Pourquoi enregistrer l'auteur tout de suite (décision du 2026-12-17) : l'API
// existante suffit, le contrat ne change pas. Si le livre est abandonné,
// l'auteur reste en base : il se supprime depuis la page Auteurs.
// Pourquoi des boutons « type=button » et pas un formulaire : ce composant vit
// DANS le formulaire du livre, et HTML interdit un formulaire dans un autre.

import { useState } from 'react';
import { createAuthor } from '../../api/catalogAdminApi.js';
import { fetchAuthors } from '../../api/catalogApi.js';
import { ErrorMessage } from '../../components/ErrorMessage.jsx';
import { FieldError, fieldErrorsOf, TextField } from '../../components/FormField.jsx';
import { useApiData } from '../../hooks/useApiData.js';

const fullName = (author) => `${author.firstName} ${author.lastName}`.trim();
// Dans la liste, « Nom, Prénom » : la liste est triée par nom (ordre de l'API),
// le nom en tête permet de la parcourir comme un index.
const listName = (author) => (author.firstName ? `${author.lastName}, ${author.firstName}` : author.lastName);

const PAGE_SIZE = 100;
// Garde-fou : au-delà de 50 pages (5 000 auteurs), une liste déroulante ne
// serait plus utilisable de toute façon ; on évite une boucle sans fin.
const MAX_PAGES = 50;

async function loadAllAuthors(signal) {
  const authors = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await fetchAuthors({ page, pageSize: PAGE_SIZE }, { signal });
    authors.push(...result.items);
    if (result.items.length === 0 || authors.length >= result.total) break;
  }
  return authors;
}

// Insère un auteur à sa place (nom puis prénom), comme le tri de l'API.
function insertSorted(authors, author) {
  const key = (item) => `${item.lastName}\u0000${item.firstName}`;
  const list = [...authors, author];
  return list.sort((a, b) => key(a).localeCompare(key(b), 'fr', { sensitivity: 'base' }));
}

export function AuthorPicker({ selected, onChange, error }) {
  const all = useApiData((signal) => loadAllAuthors(signal), []);
  // Auteurs créés ici : ajoutés à la liste sans tout recharger.
  const [created, setCreated] = useState([]);
  const [choice, setChoice] = useState('');
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [createError, setCreateError] = useState(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState(null);
  const createFields = fieldErrorsOf(createError);

  const selectedIds = new Set(selected.map((author) => author.id));
  const knownAuthors = created.reduce(insertSorted, all.data ?? []);
  // Un auteur déjà choisi disparaît de la liste : impossible de l'ajouter deux fois.
  const available = knownAuthors.filter((author) => !selectedIds.has(author.id));

  function addChosen() {
    const author = available.find((item) => item.id === choice);
    if (!author) return;
    onChange([...selected, author]);
    setChoice('');
    setNotice(`${fullName(author)} ajouté(e) aux auteurs.`);
  }

  async function createAndAdd() {
    setCreateError(null);
    setNotice(null);
    setCreating(true);
    try {
      // L'API nettoie et valide (nom obligatoire) ; ses erreurs s'affichent par champ.
      const author = await createAuthor({ lastName, firstName });
      setCreated((current) => [...current, author]);
      onChange([...selected, author]);
      setLastName('');
      setFirstName('');
      setNotice(`Auteur « ${fullName(author)} » créé et ajouté.`);
    } catch (caught) {
      setCreateError(caught);
    } finally {
      setCreating(false);
    }
  }

  // Entrée dans un champ du nouvel auteur crée l'auteur au lieu d'envoyer le
  // formulaire du livre (qui partirait sans cet auteur).
  function createOnEnter(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      createAndAdd();
    }
  }

  return (
    <fieldset className="author-picker">
      <legend>Auteurs</legend>
      {selected.length === 0 ? (
        <p>Aucun auteur.</p>
      ) : (
        <ul aria-label="Auteurs du livre">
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
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}

      <div className="author-picker-block">
        <label htmlFor="author-choice">Auteur existant</label>
        {all.status === 'error' ? (
          <ErrorMessage>{all.error.message}</ErrorMessage>
        ) : (
          <div className="author-picker-row">
            <select
              id="author-choice"
              value={choice}
              onChange={(event) => setChoice(event.target.value)}
              disabled={!all.data}
            >
              <option value="">{all.data ? 'Choisir un auteur' : 'Chargement des auteurs…'}</option>
              {available.map((author) => (
                <option key={author.id} value={author.id}>
                  {listName(author)}
                </option>
              ))}
            </select>
            <button type="button" onClick={addChosen} disabled={!choice}>
              Ajouter l'auteur
            </button>
          </div>
        )}
      </div>

      <fieldset className="author-picker-block author-picker-new">
        <legend>Créer un nouvel auteur</legend>
        {createError && !Object.keys(createFields).length && <ErrorMessage>{createError.message}</ErrorMessage>}
        <TextField
          id="new-author-last-name"
          label="Nom"
          error={createFields.lastName}
          value={lastName}
          onChange={(event) => setLastName(event.target.value)}
          onKeyDown={createOnEnter}
          maxLength={100}
          autoComplete="off"
        />
        <TextField
          id="new-author-first-name"
          label="Prénom (facultatif)"
          error={createFields.firstName}
          value={firstName}
          onChange={(event) => setFirstName(event.target.value)}
          onKeyDown={createOnEnter}
          maxLength={100}
          autoComplete="off"
        />
        <button type="button" onClick={createAndAdd} disabled={creating}>
          {creating ? 'Création…' : 'Créer et ajouter'}
        </button>
      </fieldset>
    </fieldset>
  );
}
