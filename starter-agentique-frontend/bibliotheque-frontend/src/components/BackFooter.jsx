// Pied de page présent sur toutes les pages : lien de retour vers la page
// appelante (règles dans src/navigation/backNavigation.js).
//
// Pourquoi un vrai lien (<a href>) et pas un bouton : il s'agit d'aller vers
// une autre page ; le lecteur d'écran l'annonce comme un lien, et l'ouverture
// dans un nouvel onglet (Ctrl+clic, clic du milieu) fonctionne.
// Pourquoi reculer dans l'historique (navigate(-n)) plutôt que d'empiler une
// nouvelle page : on retrouve la page appelante telle qu'on l'a laissée
// (filtres, défilement), et le bouton « Précédent » du navigateur reste cohérent.
// Pourquoi ce composant vit dans le gabarit (Layout) : il reste monté d'une
// page à l'autre et garde ainsi en mémoire le parcours de la visite.

import { useRef } from 'react';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { backTarget, createHistoryTracker, recordLocation } from '../navigation/backNavigation.js';

export function BackFooter() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const tracker = useRef(null);
  if (tracker.current === null) tracker.current = createHistoryTracker();

  recordLocation(tracker.current, location, navigationType);
  const target = backTarget(tracker.current, location.key);
  if (!target) return null;

  function handleClick(event) {
    // Ctrl/Maj/clic du milieu : laisser le navigateur ouvrir le lien ailleurs.
    if (target.delta === null || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    navigate(target.delta);
  }

  return (
    <footer className="site-footer">
      <nav aria-label="Retour">
        <Link to={target.href} onClick={handleClick} className="back-link">
          {/* Flèche décorative : le texte suffit au lecteur d'écran. */}
          <span aria-hidden="true">← </span>Retour : {target.label}
        </Link>
      </nav>
    </footer>
  );
}
