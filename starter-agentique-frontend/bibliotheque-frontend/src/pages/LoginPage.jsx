// Écran de connexion.
//
// Comment : formulaire e-mail + mot de passe ; en cas de succès, retour à la
// page demandée avant la redirection (si elle est interne) ou à l'accueil du
// rôle. Déjà connecté : redirection immédiate.
// Bibliothécaire à double authentification (audit OWASP, 7.2) : le mot de
// passe juste mène à une 2ᵉ étape, le code de l'application d'authentification
// (ou un code de secours). Pourquoi ne garder que le code dans l'état : le
// serveur se souvient lui-même de l'étape 1 (session « en attente », 5 min) ;
// le mot de passe est effacé dès qu'il a servi.
// Pourquoi un seul message « Identifiants incorrects » : le serveur ne dit
// jamais si l'e-mail existe (AB10) ; l'interface ne doit pas le deviner non plus.
// Pourquoi les attributs autocomplete : ils permettent aux gestionnaires de
// mots de passe de remplir le formulaire, ce qui favorise des mots de passe
// longs et uniques.

import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ApiError } from '../api/httpClient.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { safeRedirectTarget } from '../auth/roles.js';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { PATHS } from '../paths.js';

function messageFor(error) {
  if (error instanceof ApiError) {
    // Provisoire expiré : seul cas où le serveur précise (le mot de passe
    // était juste, rien n'est révélé) ; son message dit d'aller au guichet.
    if (error.code === 'TEMPORARY_PASSWORD_EXPIRED') return error.message;
    if (error.status === 401) return 'Identifiants incorrects.';
    if (error.status === 429) return 'Trop de tentatives, réessayez plus tard.';
    if (error.code === 'VALIDATION_ERROR') return 'Saisissez une adresse e-mail et un mot de passe valides.';
    // Les autres messages d'ApiError sont déjà génériques (httpClient).
    return error.message;
  }
  return 'Une erreur est survenue, veuillez réessayer.';
}

export function LoginPage() {
  const { status, user, signIn, verifyMfa } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  // 'password' (étape 1) ou 'code' (étape 2, second facteur).
  const [step, setStep] = useState('password');
  const [recoveryLeft, setRecoveryLeft] = useState(null);

  // La redirection découle de l'état : dès que la connexion aboutit (ou si une
  // session existait déjà), l'écran cède la place à la destination.
  if (status === 'authenticated') {
    const destination = safeRedirectTarget(location.state?.from, user.role);
    // Un code de secours vient de servir : on le dit avant de continuer, pour
    // que le bibliothécaire sache combien il lui en reste.
    if (recoveryLeft !== null) return <RecoveryCodeUsed left={recoveryLeft} to={destination} />;
    // Mot de passe provisoire : d'abord choisir le sien (audit OWASP, 7.4).
    if (user.mustChangePassword) return <Navigate to={PATHS.changePassword} replace />;
    return <Navigate to={destination} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await signIn(email, password);
      if (result.mfaRequired) {
        // Le mot de passe a servi : il ne reste pas en mémoire de la page.
        setPassword('');
        setStep('code');
        setPending(false);
      }
    } catch (caught) {
      setError(messageFor(caught));
      // Pourquoi vider le mot de passe : il ne reste pas affichable ni
      // réutilisable dans le champ après un échec (poste partagé).
      setPassword('');
      setPending(false);
    }
  }

  // Fin de l'étape 2 sur un refus définitif (délai dépassé, compte verrouillé) :
  // retour à l'étape 1 avec le message du serveur.
  function restart(message) {
    setStep('password');
    setError(message);
  }

  if (step === 'code') {
    return (
      <SecondFactorStep
        verifyMfa={verifyMfa}
        onRecoveryCodeUsed={setRecoveryLeft}
        onRestart={restart}
      />
    );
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

// Étape 2 : code de l'application d'authentification, ou code de secours.
function SecondFactorStep({ verifyMfa, onRecoveryCodeUsed, onRestart }) {
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [pending, setPending] = useState(false);
  const input = useRef(null);

  // Focus sur le champ à l'arrivée et à chaque changement de mode : la
  // personne n'a plus qu'à taper le code ; le lecteur d'écran lit le libellé.
  useEffect(() => {
    input.current?.focus();
  }, [useRecovery]);

  async function handleSubmit(event) {
    event.preventDefault();
    setFieldError(null);
    // Contrôle immédiat, même règle que l'API, pour éviter un aller-retour
    // (qui compterait comme un échec de connexion).
    const typed = code.trim();
    if (!useRecovery && !/^\d{6}$/.test(typed)) {
      setFieldError('Saisissez les 6 chiffres affichés par votre application.');
      input.current?.focus();
      return;
    }
    if (useRecovery && typed.replace(/[\s-]/g, '').length !== 10) {
      setFieldError('Un code de secours compte 10 caractères (ex. ABCDE-FGHJK).');
      input.current?.focus();
      return;
    }
    setPending(true);
    try {
      const { recoveryCodesLeft } = await verifyMfa(typed);
      if (recoveryCodesLeft !== undefined) onRecoveryCodeUsed(recoveryCodesLeft);
    } catch (caught) {
      setCode('');
      setPending(false);
      if (caught instanceof ApiError && caught.status === 400) {
        setFieldError(useRecovery ? 'Code de secours incorrect ou déjà utilisé.' : 'Code incorrect. Attendez le code suivant et réessayez.');
        input.current?.focus();
      } else if (caught instanceof ApiError && caught.status === 401) {
        // Délai de 5 min dépassé ou compte verrouillé : le serveur a fermé la
        // connexion en attente ; son message explique quoi faire.
        onRestart(caught.message);
      } else {
        setFieldError(messageFor(caught));
      }
    }
  }

  const id = 'login-code';
  return (
    <section className="login">
      <h1>Connexion</h1>
      <p role="status">
        {useRecovery
          ? 'Saisissez un de vos codes de secours. Chaque code ne sert qu’une fois.'
          : 'Ouvrez votre application d’authentification et saisissez le code à 6 chiffres affiché pour la bibliothèque.'}
      </p>
      <form className="login-form" onSubmit={handleSubmit} noValidate>
        <label htmlFor={id}>{useRecovery ? 'Code de secours' : 'Code de vérification'}</label>
        <input
          ref={input}
          id={id}
          type="text"
          // Chiffres seuls : clavier numérique sur téléphone, et remplissage
          // automatique proposé par le système (one-time-code).
          inputMode={useRecovery ? 'text' : 'numeric'}
          autoComplete={useRecovery ? 'off' : 'one-time-code'}
          autoCapitalize={useRecovery ? 'characters' : undefined}
          spellCheck={false}
          required
          maxLength={20}
          value={code}
          aria-invalid={fieldError ? true : undefined}
          aria-describedby={fieldError ? `${id}-error` : undefined}
          onChange={(event) => setCode(event.target.value)}
        />
        {fieldError && (
          <p id={`${id}-error`} className="field-error">
            {fieldError}
          </p>
        )}
        <button type="submit" disabled={pending}>
          {pending ? 'Vérification…' : 'Valider'}
        </button>
      </form>
      <p>
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setUseRecovery((current) => !current);
            setCode('');
            setFieldError(null);
          }}
        >
          {useRecovery ? 'Utiliser plutôt le code de l’application' : 'Je n’ai pas mon téléphone : utiliser un code de secours'}
        </button>
      </p>
    </section>
  );
}

// Après la connexion par un code de secours.
function RecoveryCodeUsed({ left, to }) {
  const heading = useRef(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <section className="login">
      <div className="notice">
        <h1 tabIndex={-1} ref={heading}>
          Connecté avec un code de secours
        </h1>
        <p>
          Ce code ne servira plus. Il vous en reste <strong>{left}</strong>.
          {left <= 3 &&
            ' Il vous en reste peu : si votre téléphone est perdu, demandez au responsable technique de réinitialiser votre double authentification, puis réactivez-la.'}
        </p>
        <Link to={to} className="button-link">
          Continuer
        </Link>
      </div>
    </section>
  );
}
