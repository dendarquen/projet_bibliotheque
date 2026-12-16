// Page affichée pour toute adresse inconnue.
// Pourquoi pas de lien ici : le fil d'Ariane commun (Accueil › Page
// introuvable) propose déjà le retour à l'accueil ; l'utilisateur arrivé par un
// lien périmé repart donc sans deviner une URL valide.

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
