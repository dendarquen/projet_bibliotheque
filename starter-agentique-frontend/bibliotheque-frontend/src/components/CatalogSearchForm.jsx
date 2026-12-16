// Formulaire de recherche du catalogue : texte libre et catégorie.
//
// Pourquoi le texte n'est envoyé qu'à la validation (bouton ou Entrée) : une
// requête par recherche, pas une par caractère ; plus économe pour l'API et
// plus prévisible pour un lecteur d'écran.
// Pourquoi la catégorie, elle, s'applique dès qu'on la choisit : un choix dans
// une liste est une décision complète ; sans cela, la liste affichait encore
// tous les livres tant qu'on n'avait pas cliqué sur « Rechercher ».
// Pourquoi des champs contrôlés (et non recréés à chaque changement d'URL) :
// un formulaire recréé ferait perdre le focus à l'utilisateur au clavier juste
// après son choix. La source de vérité reste l'URL : la liste affiche toujours
// la catégorie de l'URL, et le texte est resynchronisé quand l'URL change
// (bouton Précédent, lien partagé).

import { useState } from 'react';

export function CatalogSearchForm({ initialQuery, initialCategory, categories, onSearch }) {
  const [query, setQuery] = useState(initialQuery);
  // Dernier texte reçu de l'URL. Comment : s'il change, on remplace la saisie
  // pendant le rendu (méthode recommandée par React plutôt qu'un useEffect,
  // qui afficherait d'abord une valeur périmée).
  const [urlQuery, setUrlQuery] = useState(initialQuery);
  if (urlQuery !== initialQuery) {
    setUrlQuery(initialQuery);
    setQuery(initialQuery);
  }

  function handleSubmit(event) {
    event.preventDefault();
    onSearch({ q: query, category: initialCategory });
  }

  // Le texte déjà saisi (même non validé) accompagne le nouveau choix : la
  // personne garde sa recherche en changeant de catégorie.
  // Sécurité : la valeur vient des options de la liste ; une valeur forgée
  // (outils du navigateur, URL modifiée) est de toute façon validée par l'API.
  function handleCategoryChange(event) {
    onSearch({ q: query, category: event.target.value });
  }

  return (
    <form className="catalog-search" role="search" onSubmit={handleSubmit}>
      <label htmlFor="catalog-q">Titre ou auteur</label>
      {/* maxLength : même limite que l'API (100), pour un retour immédiat ;
          l'API reste seule garante de la règle. */}
      <input
        id="catalog-q"
        name="q"
        type="search"
        maxLength={100}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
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

      <button type="submit">Rechercher</button>
    </form>
  );
}
