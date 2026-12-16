// Gestion des auteurs : recherche paginée, ajout, modification (nom, prénom,
// style d'écriture), suppression. Le nom de chaque auteur mène à sa fiche
// publique.
//
// Pourquoi la suppression peut échouer (409) : un auteur lié à des livres est
// conservé ; sinon son nom disparaîtrait de ces livres. Le message de l'API
// l'explique tel quel.

import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { createAuthor, deleteAuthor, updateAuthor } from '../../api/catalogAdminApi.js';
import { fetchAuthor, fetchAuthors } from '../../api/catalogApi.js';
import { ConfirmButton } from '../../components/ConfirmButton.jsx';
import { ErrorMessage } from '../../components/ErrorMessage.jsx';
import { LoadError } from '../../components/LoadError.jsx';
import { fieldErrorsOf, TextAreaField, TextField } from '../../components/FormField.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { authorPath } from '../../paths.js';

function AuthorForm({ idPrefix, initial, submitLabel, onSubmit, onCancel }) {
  const [lastName, setLastName] = useState(initial.lastName);
  const [firstName, setFirstName] = useState(initial.firstName);
  // null (pas de description) devient un champ vide.
  const [writingStyle, setWritingStyle] = useState(initial.writingStyle ?? '');
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const fields = fieldErrorsOf(error);

  async function handleSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      // writingStyle toujours envoyé : un champ vidé efface la description
      // (l'API stocke alors null) ; l'API nettoie et valide le texte.
      await onSubmit({ lastName, firstName, writingStyle });
    } catch (caught) {
      setError(caught);
      setPending(false);
    }
  }

  return (
    <form className="inline-form" onSubmit={handleSubmit} noValidate>
      {error && <ErrorMessage>{error.message}</ErrorMessage>}
      <TextField id={`${idPrefix}-last`} label="Nom" error={fields.lastName} value={lastName}
        onChange={(event) => setLastName(event.target.value)} required maxLength={100} />
      <TextField id={`${idPrefix}-first`} label="Prénom (facultatif)" error={fields.firstName} value={firstName}
        onChange={(event) => setFirstName(event.target.value)} maxLength={100} />
      {/* Classe wide-field : la zone prend toute la largeur, sous le nom. */}
      <div className="wide-field">
        <TextAreaField id={`${idPrefix}-style`} label="Style d'écriture (facultatif)" error={fields.writingStyle}
          value={writingStyle} onChange={(event) => setWritingStyle(event.target.value)} maxLength={500} rows={3} />
      </div>
      <span className="inline-actions">
        <button type="submit" disabled={pending}>{submitLabel}</button>
        {onCancel && <button type="button" onClick={onCancel}>Annuler</button>}
      </span>
    </form>
  );
}

const fullName = (author) => `${author.firstName} ${author.lastName}`.trim();

// Modification : la liste ne contient pas la description (réponses légères),
// on charge donc la fiche de l'auteur avant d'afficher le formulaire.
// Pourquoi attendre le chargement : le formulaire lit ses valeurs initiales
// une seule fois ; affiché trop tôt, il partirait d'une description vide et
// l'enregistrement l'effacerait.
function EditAuthorForm({ author, onSaved, onCancel }) {
  const detail = useApiData((signal) => fetchAuthor(author.id, { signal }), [author.id]);
  if (detail.status === 'error') return <LoadError error={detail.error} onRetry={detail.reload} />;
  if (!detail.data) return <p role="status">Chargement de l'auteur…</p>;
  return (
    <AuthorForm
      idPrefix={`author-${author.id}`}
      initial={detail.data}
      submitLabel="Enregistrer"
      onSubmit={async (values) => {
        await updateAuthor(author.id, values);
        onSaved();
      }}
      onCancel={onCancel}
    />
  );
}

export function ManageAuthorsPage() {
  const [criteria, setCriteria] = useState({ q: '', page: 1 });
  const authors = useApiData((signal) => fetchAuthors(criteria, { signal }), [criteria.q, criteria.page]);
  const [editingId, setEditingId] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [addKey, setAddKey] = useState(0);
  const searchInput = useRef(null);
  // Une recherche est active si le critère contient autre chose que des espaces
  // (l'API traite une recherche vide comme absente).
  const searching = criteria.q.trim() !== '';

  // Retour à la liste complète après une recherche : champ vidé, page 1.
  // Pourquoi replacer le focus dans le champ : le bouton cliqué disparaît
  // (plus de recherche active) ; sans cela, l'utilisateur au clavier perdrait
  // sa position dans la page.
  function showAllAuthors() {
    searchInput.current.value = '';
    setCriteria({ q: '', page: 1 });
    searchInput.current.focus();
  }

  async function remove(author) {
    setActionError(null);
    try {
      await deleteAuthor(author.id);
      authors.reload();
    } catch (caught) {
      setActionError(caught.message);
    }
  }

  // Classes « manage-page », « entity-name » et « two-actions » : présentation
  // seulement (alignements, voir global.css), aucun effet sur le comportement.
  return (
    <section className="manage-page">
      <h1>Auteurs</h1>
      <h2>Ajouter un auteur</h2>
      <AuthorForm
        key={addKey}
        idPrefix="new-author"
        initial={{ lastName: '', firstName: '', writingStyle: '' }}
        submitLabel="Ajouter l'auteur"
        onSubmit={async (values) => {
          await createAuthor(values);
          setAddKey((value) => value + 1);
          authors.reload();
        }}
      />

      <h2>Liste des auteurs</h2>
      <form
        className="catalog-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setCriteria({ q: String(new FormData(event.currentTarget).get('q') ?? ''), page: 1 });
        }}
      >
        <label htmlFor="authors-q">Nom ou prénom</label>
        <input id="authors-q" name="q" type="search" maxLength={100} ref={searchInput} />
        <button type="submit">Rechercher</button>
        {/* Affiché seulement pendant une recherche : sur la liste complète, il
            n'aurait rien à faire. */}
        {searching && (
          <button type="button" onClick={showAllAuthors}>
            Afficher tous les auteurs
          </button>
        )}
      </form>
      {authors.status === 'error' && <LoadError error={authors.error} onRetry={authors.reload} />}
      {actionError && <ErrorMessage>{actionError}</ErrorMessage>}
      {authors.data && (
        <>
          <ul className="entity-list two-actions">
            {authors.data.items.map((author) => (
              <li key={author.id}>
                {editingId === author.id ? (
                  <EditAuthorForm
                    author={author}
                    onSaved={() => {
                      setEditingId(null);
                      authors.reload();
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <>
                    <span className="entity-name">
                      <Link to={authorPath(author.id)}>{fullName(author)}</Link>
                    </span>
                    <span className="inline-actions">
                      <button type="button" onClick={() => setEditingId(author.id)}>
                        Modifier {fullName(author)}
                      </button>
                      <ConfirmButton
                        label={`Supprimer ${fullName(author)}`}
                        confirmLabel="Confirmer la suppression"
                        onConfirm={() => remove(author)}
                      />
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
          <Pagination
            page={authors.data.page}
            pageSize={authors.data.pageSize}
            total={authors.data.total}
            onPageChange={(page) => setCriteria((current) => ({ ...current, page }))}
          />
        </>
      )}
    </section>
  );
}
