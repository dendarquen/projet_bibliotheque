// Activation de la double authentification du bibliothécaire
// (/double-authentification ; audit OWASP du 2026-12-21, contrôle 7.2).
//
// Trois temps :
//   1. « Générer ma clé » : le serveur crée une clé secrète et la renvoie une
//      fois (POST /api/auth/mfa/setup) ;
//   2. la personne l'enregistre dans son application d'authentification
//      (saisie de la clé, ou lien otpauth:// sur le téléphone) puis tape le
//      premier code affiché, preuve que l'enregistrement a réussi ;
//   3. le serveur active la MFA et renvoie 10 codes de secours, montrés ici
//      une seule fois.
// Pourquoi pas de QR code : il faudrait une dépendance (décision du
// 2026-12-21 : sans dépendance) ; la clé se saisit en quelques secondes.
// Pourquoi la clé et les codes ne vivent que dans l'état du composant :
// jamais de stockage navigateur, d'adresse ni de console (règles de sécurité).
// Ils disparaissent en quittant la page.
// Ce n'est qu'un confort : l'API exige elle-même la MFA avant toute gestion.

import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { startMfaSetup } from '../api/authApi.js';
import { ApiError } from '../api/httpClient.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { ROLES } from '../auth/roles.js';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { focusFirstInvalid, TextField } from '../components/FormField.jsx';
import { SuccessPanel } from '../components/SuccessPanel.jsx';
import { PATHS } from '../paths.js';

// Clé découpée en groupes de 4 : plus facile à recopier sans erreur.
const grouped = (secret) => secret.match(/.{1,4}/g).join(' ');

export function MfaSetupPage() {
  const { status, user, activateMfa } = useAuth();
  const location = useLocation();
  const [setup, setSetup] = useState(null); // { secret, otpauthUri }
  const [recoveryCodes, setRecoveryCodes] = useState(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState(null);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const form = useRef(null);
  const keyHeading = useRef(null);

  // À l'affichage de la clé, le focus va à son titre : le lecteur d'écran
  // annonce l'étape suivante.
  useEffect(() => {
    if (setup) keyHeading.current?.focus();
  }, [setup]);

  if (status === 'loading') return <p role="status">Vérification de la session…</p>;
  if (status !== 'authenticated') {
    return <Navigate to={PATHS.login} replace state={{ from: location.pathname }} />;
  }
  if (user.mustChangePassword) return <Navigate to={PATHS.changePassword} replace />;
  if (user.role !== ROLES.librarian) {
    return (
      <section>
        <h1>Accès refusé</h1>
        <p>Cette page n'est pas accessible avec votre compte.</p>
      </section>
    );
  }

  // 3. Codes de secours, montrés une seule fois.
  if (recoveryCodes) {
    return (
      <section>
        <h1>Double authentification</h1>
        <SuccessPanel
          id="mfa-enabled-title"
          title="Double authentification activée"
          actions={[{ to: PATHS.librarianHome, label: "J'ai noté mes codes : aller à la gestion" }]}
        >
          <p>
            Voici vos <strong>codes de secours</strong>. Ils remplacent le code du téléphone si vous ne l'avez pas
            sous la main ; <strong>chacun ne sert qu'une fois</strong>.
          </p>
          <p>
            Notez-les maintenant sur papier et rangez-les en lieu sûr (pas dans un fichier de ce poste).{' '}
            <strong>Ils ne seront plus jamais affichés.</strong>
          </p>
          <ol className="recovery-codes">
            {recoveryCodes.map((recoveryCode) => (
              <li key={recoveryCode}>{recoveryCode}</li>
            ))}
          </ol>
        </SuccessPanel>
      </section>
    );
  }

  // Déjà active (et pas en train de l'activer) : rien à faire ici.
  if (!user.mfaSetupRequired && !setup) {
    return (
      <section>
        <h1>Double authentification</h1>
        <p className="notice">La double authentification de votre compte est active.</p>
        <p>
          À chaque connexion, après votre mot de passe, saisissez le code à 6 chiffres de votre application
          d'authentification, ou un de vos codes de secours.
        </p>
        <p>
          Téléphone perdu et plus de code de secours : demandez au responsable technique de réinitialiser votre double
          authentification. Vous la réactiverez ensuite ici, avec votre nouveau téléphone.
        </p>
      </section>
    );
  }

  async function generate() {
    setError(null);
    setPending(true);
    try {
      setSetup(await startMfaSetup());
    } catch (caught) {
      setError(caught.message ?? 'Une erreur est survenue, veuillez réessayer.');
    } finally {
      setPending(false);
    }
  }

  async function confirm(event) {
    event.preventDefault();
    setError(null);
    const typed = code.trim();
    if (!/^\d{6}$/.test(typed)) {
      setCodeError('Saisissez les 6 chiffres affichés par votre application.');
      requestAnimationFrame(() => focusFirstInvalid(form.current));
      return;
    }
    setCodeError(null);
    setPending(true);
    try {
      const codes = await activateMfa(typed);
      // La clé n'est plus utile à la page : on l'oublie.
      setSetup(null);
      setRecoveryCodes(codes);
    } catch (caught) {
      setCode('');
      if (caught instanceof ApiError && caught.status === 400) {
        setCodeError("Code incorrect. Vérifiez la clé saisie dans l'application, puis tapez le code suivant.");
        requestAnimationFrame(() => focusFirstInvalid(form.current));
      } else {
        // 409 : activation périmée (autre onglet…) → recommencer.
        if (caught instanceof ApiError && caught.status === 409) setSetup(null);
        setError(caught.message ?? 'Une erreur est survenue, veuillez réessayer.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <section>
      <h1>Double authentification</h1>
      <p className="notice" role="status">
        Pour protéger les fiches des clients, la gestion demande, en plus du mot de passe, un code à 6 chiffres
        renouvelé toutes les 30 secondes par une application d'authentification sur votre téléphone.
      </p>
      {error && <ErrorMessage>{error}</ErrorMessage>}

      {!setup ? (
        <>
          <h2>1. Installer une application d'authentification</h2>
          <p>
            Si ce n'est pas déjà fait, installez sur votre téléphone une application d'authentification (celle de votre
            choix, par exemple celle fournie avec votre téléphone ou votre gestionnaire de mots de passe).
          </p>
          <h2>2. Générer votre clé</h2>
          <button type="button" className="button-primary" onClick={generate} disabled={pending}>
            {pending ? 'Génération…' : 'Générer ma clé'}
          </button>
        </>
      ) : (
        <>
          <h2 tabIndex={-1} ref={keyHeading}>
            3. Enregistrer la clé dans l'application
          </h2>
          <p>Dans l'application, ajoutez un compte « saisie manuelle de la clé », puis recopiez :</p>
          <p>
            <code className="secret-key">
              {grouped(setup.secret)}
            </code>
          </p>
          <p>
            Vous consultez cette page sur votre téléphone ? <a href={setup.otpauthUri}>Ouvrir dans l'application</a>.
          </p>
          <p>Ne communiquez cette clé à personne : elle n'est affichée qu'ici, le temps de l'enregistrer.</p>
          <h2>4. Confirmer</h2>
          <form ref={form} className="entity-form" onSubmit={confirm} noValidate>
            <TextField id="mfa-code" label="Code affiché par l'application" required inputMode="numeric"
              autoComplete="one-time-code" maxLength={6} spellCheck={false}
              value={code} onChange={(event) => setCode(event.target.value)} error={codeError} />
            {/* Désactivé pendant l'envoi : un double clic compterait deux fois. */}
            <button type="submit" className="button-primary" disabled={pending}>
              {pending ? 'Vérification…' : 'Activer la double authentification'}
            </button>
          </form>
        </>
      )}
    </section>
  );
}
