// Accueil de l'espace bibliothécaire (protégé par RequireRole).
// Pourquoi un écran minimal : la gestion des livres, clients et emprunts arrive
// aux jalons suivants ; cet écran prouve dès maintenant la séparation des rôles.

export function LibrarianHomePage() {
  return (
    <section>
      <h1>Gestion</h1>
      <p>Espace bibliothécaire. Les outils de gestion du catalogue, des clients et des emprunts arriveront ici.</p>
    </section>
  );
}
