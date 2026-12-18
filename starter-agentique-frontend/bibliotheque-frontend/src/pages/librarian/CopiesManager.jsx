// Exemplaires d'un livre : liste avec disponibilité, ajout, modification,
// suppression d'une copie jamais prêtée.
//
// Pourquoi l'ajout est bloqué pour un livre retiré : l'API le refuse (409) ;
// on l'explique avant que le bibliothécaire ne remplisse le formulaire.
// Pourquoi proposer le numéro suivant : c'est le cas courant (copie n+1), mais
// le champ reste modifiable ; l'unicité est garantie par l'API (409).

import { useState } from 'react';
import { createCopy, deleteCopy, fetchCopies, updateCopy } from '../../api/catalogAdminApi.js';
import { AvailabilityBadge } from '../../components/AvailabilityBadge.jsx';
import { ConfirmButton } from '../../components/ConfirmButton.jsx';
import { ErrorMessage } from '../../components/ErrorMessage.jsx';
import { LoadError } from '../../components/LoadError.jsx';
import { fieldErrorsOf, TextField } from '../../components/FormField.jsx';
import { useApiData } from '../../hooks/useApiData.js';

function CopyForm({ idPrefix, initial, submitLabel, onSubmit, onCancel }) {
  const [copyNumber, setCopyNumber] = useState(String(initial.copyNumber));
  const [publisher, setPublisher] = useState(initial.publisher);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const fields = fieldErrorsOf(error);

  async function handleSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await onSubmit({ copyNumber: Number(copyNumber), publisher });
    } catch (caught) {
      setError(caught);
      setPending(false);
    }
  }

  return (
    <form className="inline-form" onSubmit={handleSubmit} noValidate>
      {error && <ErrorMessage>{error.message}</ErrorMessage>}
      <TextField
        id={`${idPrefix}-number`}
        label="Numéro d'exemplaire"
        error={fields.copyNumber}
        type="number"
        min={1}
        value={copyNumber}
        onChange={(event) => setCopyNumber(event.target.value)}
        required
      />
      <TextField
        id={`${idPrefix}-publisher`}
        label="Maison d'édition"
        error={fields.publisher}
        value={publisher}
        onChange={(event) => setPublisher(event.target.value)}
        required
        maxLength={100}
      />
      <span className="inline-actions">
        <button type="submit" disabled={pending}>
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel}>
            Annuler
          </button>
        )}
      </span>
    </form>
  );
}

export function CopiesManager({ isbn, retired, onChange }) {
  const copies = useApiData((signal) => fetchCopies(isbn, { signal }), [isbn]);
  const [editingId, setEditingId] = useState(null);
  const [actionError, setActionError] = useState(null);
  // Clé du formulaire d'ajout : la changer le vide après un ajout réussi.
  const [addKey, setAddKey] = useState(0);

  // Recharge la liste ET le livre (disponibilité, nombre de copies).
  function refresh() {
    copies.reload();
    onChange?.();
  }

  async function remove(copy) {
    setActionError(null);
    try {
      await deleteCopy(copy.id);
      refresh();
    } catch (caught) {
      setActionError(caught.message);
    }
  }

  const items = copies.data?.items ?? [];
  const nextNumber = items.reduce((max, copy) => Math.max(max, copy.copyNumber), 0) + 1;

  return (
    <section aria-labelledby="copies-title">
      <h2 id="copies-title">Exemplaires</h2>
      {copies.status === 'error' && <LoadError error={copies.error} onRetry={copies.reload} />}
      {actionError && <ErrorMessage>{actionError}</ErrorMessage>}
      {copies.data && items.length === 0 && <p>Aucun exemplaire.</p>}
      {items.length > 0 && (
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Numéro</th>
              <th scope="col">Maison d'édition</th>
              <th scope="col">Disponibilité</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((copy) =>
              editingId === copy.id ? (
                <tr key={copy.id}>
                  <td colSpan={4}>
                    <CopyForm
                      idPrefix={`copy-${copy.id}`}
                      initial={copy}
                      submitLabel="Enregistrer"
                      onSubmit={async (values) => {
                        await updateCopy(copy.id, values);
                        setEditingId(null);
                        refresh();
                      }}
                      onCancel={() => setEditingId(null)}
                    />
                  </td>
                </tr>
              ) : (
                <tr key={copy.id}>
                  <td>{copy.copyNumber}</td>
                  <td>{copy.publisher}</td>
                  <td>
                    <AvailabilityBadge available={copy.available} />
                    {/* Pourquoi le préciser : une copie réservée est en rayon mais
                        promise à un client (liste de souhaits actée). */}
                    {copy.reserved && <span className="wish-book-meta"> (réservé)</span>}
                  </td>
                  <td className="inline-actions">
                    <button type="button" onClick={() => setEditingId(copy.id)}>
                      Modifier l'exemplaire {copy.copyNumber}
                    </button>
                    <ConfirmButton
                      label={`Supprimer l'exemplaire ${copy.copyNumber}`}
                      confirmLabel="Confirmer la suppression"
                      onConfirm={() => remove(copy)}
                    />
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      )}

      <h3>Ajouter un exemplaire</h3>
      {retired ? (
        <p>Ce livre est retiré du catalogue : remettez-le en service pour ajouter un exemplaire.</p>
      ) : (
        copies.data && (
          <CopyForm
            key={`${addKey}-${nextNumber}`}
            idPrefix="new-copy"
            initial={{ copyNumber: nextNumber, publisher: '' }}
            submitLabel="Ajouter l'exemplaire"
            onSubmit={async (values) => {
              await createCopy(isbn, values);
              setAddKey((value) => value + 1);
              refresh();
            }}
          />
        )
      )}
    </section>
  );
}
