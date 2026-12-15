// Page affichée pour toute adresse inconnue.
// Pourquoi un lien de retour : l'utilisateur arrivé par un lien périmé doit
// pouvoir repartir sans deviner une URL valide.

import { Link } from 'react-router-dom';
import { PATHS } from '../paths.js';

export function NotFoundPage() {
  return (
    <section>
      <h1>Page introuvable</h1>
      <p>
        Cette adresse ne correspond à aucune page. <Link to={PATHS.home}>Retour à l'accueil</Link>
      </p>
    </section>
  );
}
