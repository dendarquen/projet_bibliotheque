// Bouton d'action irréversible en deux temps (« Supprimer » puis « Confirmer »).
//
// Pourquoi pas window.confirm : la boîte native bloque la page, ne suit pas le
// style de l'application et se teste mal. Ici, le premier clic fait apparaître
// la confirmation à côté ; un clic accidentel ne supprime donc rien.
// variant : « danger » (par défaut, suppression, annulation) ou « primary »
// (action importante mais non destructrice, ex. enregistrer un emprunt).
// accessibleName (facultatif) : nom complet du premier bouton pour les
// lecteurs d'écran, quand le même libellé se répète sur chaque ligne d'un
// tableau (ex. « Marquer comme emprunté : Les Jardins de brume »).

import { useState } from 'react';

export function ConfirmButton({ label, confirmLabel, onConfirm, disabled = false, variant = 'danger', accessibleName }) {
  const className = variant === 'primary' ? 'button-primary' : 'danger';
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);

  if (!asking) {
    return (
      <button type="button" className={className} disabled={disabled} onClick={() => setAsking(true)}
        aria-label={accessibleName}>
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
      <button type="button" className={className} disabled={pending} onClick={confirm}>
        {confirmLabel}
      </button>
      <button type="button" disabled={pending} onClick={() => setAsking(false)}>
        Annuler
      </button>
    </span>
  );
}
