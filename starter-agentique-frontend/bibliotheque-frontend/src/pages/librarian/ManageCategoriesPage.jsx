// Gestion des catégories : liste, ajout, renommage.
//
// Pourquoi pas de suppression : le contrat d'API ne la prévoit pas (décision du
// 2026-12-15) ; une catégorie utilisée par des livres ne pourrait de toute façon
// pas disparaître sans eux.

import { useState } from 'react';
import { createCategory, updateCategory } from '../../api/catalogAdminApi.js';
import { fetchCategories } from '../../api/catalogApi.js';
import { ErrorMessage } from '../../components/ErrorMessage.jsx';
import { LoadError } from '../../components/LoadError.jsx';
import { fieldErrorsOf, TextField } from '../../components/FormField.jsx';
import { useApiData } from '../../hooks/useApiData.js';

function CategoryForm({ idPrefix, initialName, label, submitLabel, onSubmit, onCancel }) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await onSubmit({ name });
    } catch (caught) {
      setError(caught);
      setPending(false);
    }
  }

  return (
    <form className="inline-form" onSubmit={handleSubmit} noValidate>
      {error && <ErrorMessage>{error.message}</ErrorMessage>}
      <TextField id={`${idPrefix}-name`} label={label} error={fieldErrorsOf(error).name} value={name}
        onChange={(event) => setName(event.target.value)} required maxLength={50} />
      <span className="inline-actions">
        <button type="submit" disabled={pending}>{submitLabel}</button>
        {onCancel && <button type="button" onClick={onCancel}>Annuler</button>}
      </span>
    </form>
  );
}

export function ManageCategoriesPage() {
  const categories = useApiData((signal) => fetchCategories({ signal }), []);
  const [editingId, setEditingId] = useState(null);
  const [addKey, setAddKey] = useState(0);

  // Classes « manage-page » et « entity-name » : présentation seulement
  // (alignements, voir global.css), aucun effet sur le comportement.
  return (
    <section className="manage-page">
      <h1>Catégories</h1>
      <CategoryForm
        key={addKey}
        idPrefix="new-category"
        initialName=""
        label="Nouvelle catégorie"
        submitLabel="Ajouter la catégorie"
        onSubmit={async (values) => {
          await createCategory(values);
          setAddKey((value) => value + 1);
          categories.reload();
        }}
      />
      {categories.status === 'error' && <LoadError error={categories.error} onRetry={categories.reload} />}
      {categories.data && (
        <ul className="entity-list">
          {categories.data.items.map((category) => (
            <li key={category.id}>
              {editingId === category.id ? (
                <CategoryForm
                  idPrefix={`category-${category.id}`}
                  initialName={category.name}
                  label={`Nouveau nom pour ${category.name}`}
                  submitLabel="Enregistrer"
                  onSubmit={async (values) => {
                    await updateCategory(category.id, values);
                    setEditingId(null);
                    categories.reload();
                  }}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <>
                  <span className="entity-name">{category.name}</span>
                  <button type="button" onClick={() => setEditingId(category.id)}>
                    Renommer {category.name}
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
