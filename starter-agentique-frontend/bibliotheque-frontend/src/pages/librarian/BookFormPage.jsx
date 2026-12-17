// Création (/gestion/livres/nouveau) ou modification (/gestion/livres/:isbn)
// d'un livre, avec ses exemplaires et sa suppression.
//
// Après création (décision du 2026-12-17) : on reste sur « Ajouter un livre »,
// le formulaire est vidé (remonté avec une nouvelle clé) et un encadré propose
// trois suites : voir la fiche de gestion du livre, encoder un autre livre,
// revenir à la liste des livres. Pourquoi : le bibliothécaire encode souvent
// plusieurs livres d'affilée ; il ne doit pas repartir d'un formulaire rempli
// ni naviguer pour retrouver l'écran d'ajout.
// Suppression (décision du 2026-12-15) : seulement pour un livre jamais
// emprunté ni suggéré ; sinon l'API répond 409 sans rien modifier, et l'écran
// invite à cocher « Retiré du catalogue ».

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { createBook, deleteBook, updateBook } from '../../api/catalogAdminApi.js';
import { fetchBook, fetchCategories } from '../../api/catalogApi.js';
import { ConfirmButton } from '../../components/ConfirmButton.jsx';
import { ErrorMessage } from '../../components/ErrorMessage.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { librarianBookPath, PATHS } from '../../paths.js';
import { BookForm } from './BookForm.jsx';
import { CopiesManager } from './CopiesManager.jsx';

export function BookFormPage() {
  const { isbn } = useParams();
  const editing = isbn !== undefined;
  const navigate = useNavigate();
  const categories = useApiData((signal) => fetchCategories({ signal }), []);
  const book = useApiData(
    (signal) => (editing ? fetchBook(isbn, { includeRetired: true }, { signal }) : Promise.resolve(null)),
    [isbn],
  );
  const [deleteError, setDeleteError] = useState(null);
  // Dernier livre créé (encadré de confirmation) et numéro du formulaire vierge.
  const [created, setCreated] = useState(null);
  const [formVersion, setFormVersion] = useState(0);
  const createdTitle = useRef(null);

  // Pourquoi déplacer le focus sur l'encadré : le formulaire vidé ne dit pas
  // que l'enregistrement a réussi ; le lecteur d'écran lit la confirmation et
  // le clavier arrive directement sur les trois choix.
  useEffect(() => {
    if (created) createdTitle.current?.focus();
  }, [created]);

  if (categories.status === 'error') return <ErrorMessage>{categories.error.message}</ErrorMessage>;
  if (book.status === 'error') {
    return (
      <section>
        <ErrorMessage>{book.error.status === 404 ? 'Livre introuvable.' : book.error.message}</ErrorMessage>
      </section>
    );
  }
  if (!categories.data || (editing && !book.data)) return <p role="status">Chargement…</p>;

  async function submit(values) {
    if (editing) {
      await updateBook(isbn, values);
      book.reload();
    } else {
      const book = await createBook(values);
      setCreated(book);
      setFormVersion((version) => version + 1);
    }
  }

  function encodeAnother() {
    setCreated(null);
    // Le formulaire est déjà vide : on place le curseur sur son premier champ.
    document.getElementById('book-isbn')?.focus();
  }

  async function remove() {
    setDeleteError(null);
    try {
      await deleteBook(isbn);
      navigate(PATHS.librarianBooks, { replace: true, state: { notice: 'Livre supprimé.' } });
    } catch (caught) {
      setDeleteError(caught.message);
    }
  }

  return (
    <section>
      <h1>{editing ? `Modifier « ${book.data.title} »` : 'Ajouter un livre'}</h1>
      {editing && (
        <p>
          ISBN {book.data.isbn} — {book.data.retired ? 'Retiré du catalogue' : 'En service'} —{' '}
          {book.data.availableCopies} exemplaire(s) disponible(s) sur {book.data.totalCopies}
        </p>
      )}
      {created && (
        <section className="notice created-book" aria-labelledby="created-book-title">
          <h2 id="created-book-title" tabIndex={-1} ref={createdTitle}>
            Livre ajouté
          </h2>
          <p>
            « {created.title} » a été ajouté au catalogue avec {created.totalCopies} exemplaire(s).
          </p>
          <ul className="created-book-actions">
            <li>
              <Link to={librarianBookPath(created.isbn)}>Voir le livre ajouté</Link>
            </li>
            <li>
              <button type="button" onClick={encodeAnother}>
                Encoder un nouveau livre
              </button>
            </li>
            <li>
              <Link to={PATHS.librarianBooks}>Retour à la liste des livres</Link>
            </li>
          </ul>
        </section>
      )}
      <BookForm
        key={isbn ?? `nouveau-${formVersion}`}
        initialBook={book.data}
        categories={categories.data.items}
        onSubmit={submit}
      />
      {editing && (
        <>
          <CopiesManager isbn={isbn} retired={book.data.retired} onChange={book.reload} />
          <section aria-labelledby="delete-title">
            <h2 id="delete-title">Supprimer le livre</h2>
            <p>Possible seulement pour un livre jamais emprunté ni suggéré. Sinon, cochez « Retiré du catalogue ».</p>
            {deleteError && <ErrorMessage>{deleteError}</ErrorMessage>}
            <ConfirmButton label="Supprimer le livre" confirmLabel="Confirmer la suppression définitive" onConfirm={remove} />
          </section>
        </>
      )}
    </section>
  );
}
