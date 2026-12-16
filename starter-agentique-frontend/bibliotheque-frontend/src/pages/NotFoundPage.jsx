// Page affichée pour toute adresse inconnue.
// Pourquoi pas de lien ici : le lien « Retour » commun, en bas de page
// (BackFooter), ramène à la page précédente, ou à l'accueil si l'on arrive par
// un lien périmé ; l'utilisateur repart donc sans deviner une URL valide.

export function NotFoundPage() {
  return (
    <section>
      <h1>Page introuvable</h1>
      <p>
        Cette adresse ne correspond à aucune page.
      </p>
    </section>
  );
}
