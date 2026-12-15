// Message d'erreur affiché à l'utilisateur.
// Pourquoi role="alert" : le lecteur d'écran annonce immédiatement l'erreur,
// sans que l'utilisateur ait à la chercher (docs/rules/development.md).
// Le texte reçu est rendu par JSX, donc échappé.

export function ErrorMessage({ children }) {
  return (
    <p className="error-message" role="alert">
      {children}
    </p>
  );
}
