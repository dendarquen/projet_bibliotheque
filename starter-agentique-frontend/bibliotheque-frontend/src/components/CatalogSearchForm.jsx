// Formulaire de recherche du catalogue : texte libre et catégorie.
//
// Texte : recherche pendant la frappe (SearchField, décision du 2026-12-17) ;
// une requête par pause de frappe, pas une par caractère. Le nombre de
// résultats est annoncé (role="status") pour le lecteur d'écran.
// Pourquoi la catégorie, elle, s'applique dès qu'on la choisit : un choix dans
// une liste est une décision complète ; sans cela, la liste affichait encore
// tous les livres tant qu'on n'avait pas cliqué sur « Rechercher ».
// Pourquoi des champs contrôlés (et non recréés à chaque changement d'URL) :
// un formulaire recréé ferait perdre le focus à l'utilisateur au clavier juste
// après son choix. La source de vérité reste l'URL : la liste affiche toujours
// la catégorie de l'URL, et le texte est resynchronisé quand l'URL change
// (bouton Précédent, lien partagé).

import { useRef } from 'react';
import { SearchField } from './SearchField.jsx';

export function CatalogSearchForm({ initialQuery, initialCategory, categories, onSearch }) {
  // Texte tapé, même pas encore cherché (délai de frappe en cours).
  const typed = useRef(initialQuery);

  // Le texte déjà saisi accompagne le nouveau choix : la personne garde sa
  // recherche en changeant de catégorie, même si elle n'a pas attendu le délai.
  // Sécurité : la valeur vient des options de la liste ; une valeur forgée
  // (outils du navigateur, URL modifiée) est de toute façon validée par l'API.
  function handleCategoryChange(event) {
    onSearch({ q: typed.current, category: event.target.value });
  }

  return (
    <div className="catalog-search" role="search">
      {/* maxLength : même limite que l'API (100), pour un retour immédiat ;
          l'API reste seule garante de la règle. */}
      <SearchField
        id="catalog-q"
        label="Titre ou auteur"
        value={initialQuery}
        autoComplete="on"
        onTextChange={(text) => {
          typed.current = text;
        }}
        onSearch={(q, { commit }) => onSearch({ q, category: initialCategory }, { commit })}
      />

      <label htmlFor="catalog-category">Catégorie</label>
      <select id="catalog-category" name="category" value={initialCategory} onChange={handleCategoryChange}>
        <option value="">Toutes les catégories</option>
        {categories.map((category) => (
          <option key={category.id} value={String(category.id)}>
            {category.name}
          </option>
        ))}
      </select>
    </div>
  );
}
