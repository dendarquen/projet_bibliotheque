// Formulaire de recherche du catalogue : texte libre et catégorie.
//
// Pourquoi un formulaire soumis (et non une recherche à chaque frappe) : une
// requête par recherche validée, pas une par caractère ; c'est plus économe
// pour l'API et plus prévisible pour un lecteur d'écran.
// Pourquoi des champs non contrôlés (defaultValue) : la source de vérité est
// l'URL ; le parent recrée le formulaire (prop `key`) quand l'URL change, par
// exemple avec le bouton Précédent du navigateur.

export function CatalogSearchForm({ initialQuery, initialCategory, categories, onSearch }) {
  function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSearch({ q: String(form.get('q') ?? ''), category: String(form.get('category') ?? '') });
  }

  return (
    <form className="catalog-search" role="search" onSubmit={handleSubmit}>
      <label htmlFor="catalog-q">Titre ou auteur</label>
      {/* maxLength : même limite que l'API (100), pour un retour immédiat ;
          l'API reste seule garante de la règle. */}
      <input id="catalog-q" name="q" type="search" maxLength={100} defaultValue={initialQuery} />

      <label htmlFor="catalog-category">Catégorie</label>
      <select id="catalog-category" name="category" defaultValue={initialCategory}>
        <option value="">Toutes les catégories</option>
        {categories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </select>

      <button type="submit">Rechercher</button>
    </form>
  );
}
