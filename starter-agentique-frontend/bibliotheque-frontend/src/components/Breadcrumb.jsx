// Fil d'Ariane affiché sous le menu, sur toutes les pages sauf l'accueil
// (sommet du site : rien au-dessus). Règles dans src/navigation/breadcrumbs.js.
//
// Accessibilité (modèle WAI-ARIA « Breadcrumb ») : zone <nav> nommée « Fil
// d'Ariane », liste ORDONNÉE (l'ordre a un sens), page courante marquée
// aria-current="page" et non cliquable ; les séparateurs « › » sont ajoutés en
// CSS et ignorés des lecteurs d'écran.
// Pourquoi mémoriser la dernière adresse complète de chaque page (filtres,
// numéro de page) : cliquer sur « Catalogue » depuis une fiche de livre ramène
// au catalogue tel qu'on l'a laissé. Mémoire seulement : rien n'est écrit dans
// le stockage du navigateur.
// Pourquoi ce composant vit dans le gabarit (Layout) : il reste monté d'une
// page à l'autre et garde ainsi cette mémoire pendant la visite.

import { useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { breadcrumbTrail } from '../navigation/breadcrumbs.js';

export function Breadcrumb() {
  const { pathname, search } = useLocation();
  const lastSearch = useRef(new Map());
  const trail = breadcrumbTrail(pathname);
  // Le chemin vient de la liste fixe ; seule la partie « ?… » vient de l'URL
  // déjà visitée de CETTE page : elle ne peut pas changer de site.
  lastSearch.current.set(trail.at(-1).path, search);

  if (trail.length < 2) return null;

  return (
    <nav aria-label="Fil d'Ariane" className="breadcrumb">
      <ol>
        {trail.map((item, index) =>
          index === trail.length - 1 ? (
            <li key={item.path} aria-current="page">
              {item.label}
            </li>
          ) : (
            <li key={item.path}>
              <Link to={item.path + (lastSearch.current.get(item.path) ?? '')}>{item.label}</Link>
            </li>
          ),
        )}
      </ol>
    </nav>
  );
}
