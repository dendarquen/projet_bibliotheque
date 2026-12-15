// Bouton d'action irréversible en deux temps (« Supprimer » puis « Confirmer »).
//
// Pourquoi pas window.confirm : la boîte native bloque la page, ne suit pas le
// style de l'application et se teste mal. Ici, le premier clic fait apparaître
// la confirmation à côté ; un clic accidentel ne supprime donc rien.

import { useState } from 'react';

export function ConfirmButton({ label, confirmLabel, onConfirm, disabled = false }) {
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);

  if (!asking) {
    return (
      <button type="button" className="danger" disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }

  async function confirm() {
    setPending(true);
    try {
      await onConfirm();
    } finally {
      setPending(false);
      setAsking(false);
    }
  }

  return (
    <span className="inline-actions">
      <button type="button" className="danger" disabled={pending} onClick={confirm}>
        {confirmLabel}
      </button>
      <button type="button" disabled={pending} onClick={() => setAsking(false)}>
        Annuler
      </button>
    </span>
  );
}
