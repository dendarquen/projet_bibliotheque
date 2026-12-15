// Indicateur de disponibilité d'un livre.
// Pourquoi un texte et pas seulement une couleur : une personne daltonienne ou
// utilisant un lecteur d'écran doit recevoir la même information
// (accessibilité, docs/rules/development.md).

export function AvailabilityBadge({ available }) {
  return (
    <span className={`availability ${available ? 'availability-yes' : 'availability-no'}`}>
      {available ? 'Disponible' : 'Indisponible'}
    </span>
  );
}
