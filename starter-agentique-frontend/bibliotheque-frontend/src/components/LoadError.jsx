// Échec de chargement d'une liste ou d'une fiche, avec bouton « Réessayer ».
// Pourquoi : une coupure réseau ou un délai dépassé est souvent passager ;
// l'utilisateur doit pouvoir relancer le chargement sans recharger toute la
// page (et perdre ses filtres). Le message vient de httpClient (texte neutre
// pour NETWORK_ERROR / TIMEOUT, jamais de détail technique).

import { ErrorMessage } from './ErrorMessage.jsx';

export function LoadError({ error, onRetry }) {
  return (
    <div className="load-error">
      <ErrorMessage>{error.message}</ErrorMessage>
      <button type="button" onClick={onRetry}>
        Réessayer
      </button>
    </div>
  );
}
