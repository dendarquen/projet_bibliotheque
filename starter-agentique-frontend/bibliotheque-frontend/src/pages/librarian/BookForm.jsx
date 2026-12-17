// Formulaire d'un livre (création ou modification).
//
// Comment : champs contrôlés ; à l'envoi, l'API valide tout et renvoie, en cas
// de refus, un message par champ (affiché sous le champ concerné) ou un 409
// (doublon) affiché en tête.
// Pourquoi l'ISBN n'est saisi qu'à la création : c'est la clé du livre côté
// API (non modifiable par PUT).
// Pourquoi pas de contrôle de la clé ISBN ici : l'API la vérifie ; dupliquer
// l'algorithme risquerait deux règles divergentes. Seules des aides de saisie
// (required, maxLength) sont posées, pour un retour immédiat.
// Pourquoi le nombre d'exemplaires et leur maison d'édition seulement à la
// création : l'API crée alors les exemplaires 1 à N avec le livre ; ensuite,
// chaque exemplaire se gère un par un sur la fiche (éditeurs différents possibles).

import { useState } from 'react';
import { ErrorMessage } from '../../components/ErrorMessage.jsx';
import { fieldErrorsOf, SelectField, TextAreaField, TextField } from '../../components/FormField.jsx';
import { AuthorPicker } from './AuthorPicker.jsx';

export function BookForm({ initialBook, categories, onSubmit }) {
  const editing = Boolean(initialBook);
  const [isbn, setIsbn] = useState('');
  const [title, setTitle] = useState(initialBook?.title ?? '');
  const [categoryId, setCategoryId] = useState(initialBook ? String(initialBook.category.id) : '');
  const [authors, setAuthors] = useState(initialBook?.authors ?? []);
  const [retired, setRetired] = useState(initialBook?.retired ?? false);
  // Résumé facultatif ; null (pas de résumé) devient un champ vide.
  const [summary, setSummary] = useState(initialBook?.summary ?? '');
  // 1 par défaut : un livre est créé avec au moins un exemplaire (règle de l'API).
  const [copyCount, setCopyCount] = useState('1');
  const [publisher, setPublisher] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const fields = fieldErrorsOf(error);

  async function handleSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setNotice(null);
    const book = {
      title,
      // Number('') vaut 0 : l'API refusera la catégorie avec un message clair.
      categoryId: Number(categoryId),
      authorIds: authors.map((author) => author.id),
      // Toujours envoyé : un champ vidé efface le résumé (l'API stocke alors
      // null) ; le texte est nettoyé et validé par l'API, seule juge.
      summary,
      // Number('') vaut 0 : l'API refusera le nombre avec un message clair.
      ...(editing ? { retired } : { isbn, copyCount: Number(copyCount), publisher }),
    };
    try {
      await onSubmit(book);
      if (editing) setNotice('Modifications enregistrées.');
    } catch (caught) {
      setError(caught);
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="entity-form" onSubmit={handleSubmit} noValidate>
      {error && <ErrorMessage>{error.message}</ErrorMessage>}
      {notice && <p role="status" className="notice">{notice}</p>}
      {!editing && (
        <TextField
          id="book-isbn"
          label="ISBN (10 ou 13 chiffres, tirets acceptés)"
          error={fields.isbn}
          value={isbn}
          onChange={(event) => setIsbn(event.target.value)}
          required
          maxLength={20}
          inputMode="numeric"
        />
      )}
      <TextField
        id="book-title"
        label="Titre"
        error={fields.title}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        required
        maxLength={255}
      />
      <SelectField
        id="book-category"
        label="Catégorie"
        error={fields.categoryId}
        value={categoryId}
        onChange={(event) => setCategoryId(event.target.value)}
        required
      >
        <option value="">Choisir une catégorie</option>
        {categories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </SelectField>
      <AuthorPicker
        selected={authors}
        onChange={setAuthors}
        error={fields.authorIds ?? Object.entries(fields).find(([key]) => key.startsWith('authorIds.'))?.[1]}
      />
      {!editing && (
        <>
          <TextField
            id="book-copy-count"
            label="Nombre d'exemplaires disponibles (1 à 50)"
            error={fields.copyCount}
            type="number"
            min={1}
            max={50}
            step={1}
            value={copyCount}
            onChange={(event) => setCopyCount(event.target.value)}
            required
          />
          <TextField
            id="book-publisher"
            label="Maison d'édition des exemplaires"
            error={fields.publisher}
            value={publisher}
            onChange={(event) => setPublisher(event.target.value)}
            required
            maxLength={100}
          />
        </>
      )}
      <TextAreaField
        id="book-summary"
        label="Résumé (facultatif)"
        error={fields.summary}
        value={summary}
        onChange={(event) => setSummary(event.target.value)}
        maxLength={1000}
        rows={6}
      />
      {editing && (
        <div className="form-field form-check">
          <input id="book-retired" type="checkbox" checked={retired} onChange={(event) => setRetired(event.target.checked)} />
          <label htmlFor="book-retired">Retiré du catalogue (plus visible ni empruntable ; les retours restent possibles)</label>
        </div>
      )}
      <button type="submit" disabled={pending}>
        {pending ? 'Enregistrement…' : editing ? 'Enregistrer les modifications' : 'Créer le livre'}
      </button>
    </form>
  );
}
