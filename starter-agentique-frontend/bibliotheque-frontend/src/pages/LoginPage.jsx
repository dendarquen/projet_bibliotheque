// Écran de connexion.
//
// Comment : formulaire e-mail + mot de passe ; en cas de succès, retour à la
// page demandée avant la redirection (si elle est interne) ou à l'accueil du
// rôle. Déjà connecté : redirection immédiate.
// Pourquoi un seul message « Identifiants incorrects » : le serveur ne dit
// jamais si l'e-mail existe (AB10) ; l'interface ne doit pas le deviner non plus.
// Pourquoi les attributs autocomplete : ils permettent aux gestionnaires de
// mots de passe de remplir le formulaire, ce qui favorise des mots de passe
// longs et uniques.

import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ApiError } from '../api/httpClient.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { safeRedirectTarget } from '../auth/roles.js';
import { ErrorMessage } from '../components/ErrorMessage.jsx';

function messageFor(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Identifiants incorrects.';
    if (error.status === 429) return 'Trop de tentatives, réessayez plus tard.';
    if (error.code === 'VALIDATION_ERROR') return 'Saisissez une adresse e-mail et un mot de passe valides.';
    // Les autres messages d'ApiError sont déjà génériques (httpClient).
    return error.message;
  }
  return 'Une erreur est survenue, veuillez réessayer.';
}

export function LoginPage() {
  const { status, user, signIn } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  // La redirection découle de l'état : dès que la connexion aboutit (ou si une
  // session existait déjà), l'écran cède la place à la destination.
  if (status === 'authenticated') {
    return <Navigate to={safeRedirectTarget(location.state?.from, user.role)} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await signIn(email, password);
    } catch (caught) {
      setError(messageFor(caught));
      // Pourquoi vider le mot de passe : il ne reste pas affichable ni
      // réutilisable dans le champ après un échec (poste partagé).
      setPassword('');
      setPending(false);
    }
  }

  return (
    <section className="login">
      <h1>Connexion</h1>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <form className="login-form" onSubmit={handleSubmit}>
        <label htmlFor="login-email">Adresse e-mail</label>
        <input
          id="login-email"
          type="email"
          autoComplete="username"
          required
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <label htmlFor="login-password">Mot de passe</label>
        <input
          id="login-password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={1024}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {/* Désactivé pendant l'envoi : évite les doubles soumissions, qui
            compteraient deux fois dans la limite de tentatives. */}
        <button type="submit" disabled={pending}>
          {pending ? 'Connexion…' : 'Se connecter'}
        </button>
      </form>
    </section>
  );
}
