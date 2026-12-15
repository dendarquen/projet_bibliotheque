// Accueil de l'espace bibliothécaire (protégé par RequireRole).
// Pourquoi une page d'entrée : elle regroupe les outils de gestion ; les
// emprunts et clients s'y ajouteront au jalon 5.

import { Link } from 'react-router-dom';
import { PATHS } from '../../paths.js';

export function LibrarianHomePage() {
  return (
    <section>
      <h1>Gestion</h1>
      <ul className="link-list">
        <li>
          <Link to={PATHS.librarianBooks}>Livres et exemplaires</Link>
        </li>
        <li>
          <Link to={PATHS.librarianAuthors}>Auteurs</Link>
        </li>
        <li>
          <Link to={PATHS.librarianCategories}>Catégories</Link>
        </li>
      </ul>
    </section>
  );
}
