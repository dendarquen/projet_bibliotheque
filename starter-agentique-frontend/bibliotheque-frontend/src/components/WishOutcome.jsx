// Résultat d'un livre d'une liste de souhaits actée (décisions du 2026-12-18).
//
// Comment : rien tant que la liste est en attente ; sinon « Réservé » (avec le
// numéro d'exemplaire et la date limite) ou « Non honoré ». Une réservation
// terminée dit pourquoi : empruntée, annulée ou expirée.
// Pourquoi un texte et pas seulement une couleur : l'information doit passer
// aussi pour un lecteur d'écran ou une personne daltonienne.
// `forClient` : formulation adressée au client (« Réservé pour vous »).

import { formatDateTime } from '../utils/dates.js';

const ENDED = {
  borrowed: 'emprunté',
  cancelled: 'réservation annulée',
  expired: 'réservation expirée',
};

export function WishOutcome({ book, forClient = false }) {
  if (!book.outcome) return null;
  if (book.outcome === 'not_honored') {
    return (
      <span className="wish-outcome wish-outcome-no">
        {forClient ? "Non disponible lors du traitement" : 'Non honoré (plus d\'exemplaire libre)'}
      </span>
    );
  }
  const { reservation } = book;
  if (!reservation) return <span className="wish-outcome wish-outcome-yes">Réservé</span>;
  if (reservation.status !== 'active') {
    return (
      <span className="wish-outcome wish-outcome-ended">
        Réservé (exemplaire n° {reservation.copyNumber}) — {ENDED[reservation.status] ?? 'terminé'}
      </span>
    );
  }
  return (
    <span className="wish-outcome wish-outcome-yes">
      {forClient ? 'Réservé pour vous' : 'Réservé'} — exemplaire n° {reservation.copyNumber}, jusqu'au{' '}
      {formatDateTime(reservation.expiresAt)}
    </span>
  );
}
