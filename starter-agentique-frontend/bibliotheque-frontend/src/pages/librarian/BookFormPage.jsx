// Création (/gestion/livres/nouveau) ou modification (/gestion/livres/:isbn)
// d'un livre, avec ses exemplaires et sa suppression.
//
// Pourquoi rediriger vers la fiche après création : l'étape suivante naturelle
// est d'ajouter les exemplaires, possible seulement une fois le livre créé.
// Suppression (décision du 2026-12-15) : seulement pour un livre jamais
// emprunté ni suggéré ; sinon l'API répond 409 sans rien modifier, et l'écran
// invite à cocher « Retiré du catalogue ».

import { useState } from 'react';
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

  if (categories.status === 'error') return <ErrorMessage>{categories.error.message}</ErrorMessage>;
  if (book.status === 'error') {
    return (
      <section>
        <ErrorMessage>{book.error.status === 404 ? 'Livre introuvable.' : book.error.message}</ErrorMessage>
        <Link to={PATHS.librarianBooks}>Retour à la liste des livres</Link>
      </section>
    );
  }
  if (!categories.data || (editing && !book.data)) return <p role="status">Chargement…</p>;

  async function submit(values) {
    if (editing) {
      await updateBook(isbn, values);
      book.reload();
    } else {
      const created = await createBook(values);
      navigate(librarianBookPath(created.isbn), { replace: true });
    }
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
      <p>
        <Link to={PATHS.librarianBooks}>Retour à la liste des livres</Link>
      </p>
      <h1>{editing ? `Modifier « ${book.data.title} »` : 'Ajouter un livre'}</h1>
      {editing && (
        <p>
          ISBN {book.data.isbn} — {book.data.retired ? 'Retiré du catalogue' : 'En service'} —{' '}
          {book.data.availableCopies} exemplaire(s) disponible(s) sur {book.data.totalCopies}
        </p>
      )}
      <BookForm
        key={isbn ?? 'nouveau'}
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
