// Accueil de l'espace client (protégé par RequireRole).
// Pourquoi un écran minimal : les emprunts et recommandations arrivent aux
// jalons suivants ; cet écran prouve dès maintenant le parcours de connexion.

import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { PATHS } from '../paths.js';

export function ClientHomePage() {
  const { user } = useAuth();
  return (
    <section>
      <h1>Mon espace</h1>
      <p>Bonjour {user.firstName ?? ''}, vous êtes connecté.</p>
      <p>
        Vous pouvez parcourir le <Link to={PATHS.catalog}>catalogue</Link>. Le suivi de vos emprunts et les
        recommandations seront bientôt disponibles ici.
      </p>
    </section>
  );
}
