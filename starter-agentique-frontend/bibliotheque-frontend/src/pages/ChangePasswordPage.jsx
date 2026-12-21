// Choix d'un nouveau mot de passe (/mon-mot-de-passe), pour tout utilisateur
// connecté (audit OWASP du 2026-12-21, contrôle 7.4).
//
// Deux usages :
//   - IMPOSÉ : le mot de passe est provisoire (remis au guichet) ; les gardes
//     de route renvoient ici tant qu'il n'est pas changé ;
//   - VOLONTAIRE : depuis l'espace client ou la gestion.
// Pourquoi l'ancien mot de passe est redemandé : sur un poste resté ouvert, un
// tiers ne doit pas pouvoir s'approprier le compte.
// Pourquoi une confirmation : une faute de frappe dans un champ masqué
// rendrait le compte inaccessible.
// Ce n'est qu'un confort : l'API applique elle-même toutes ces règles (longueur,
// différent de l'actuel, routes bloquées tant que le provisoire n'est pas changé).
// Les mots de passe ne vivent que dans l'état de ce composant, jamais dans le
// navigateur (stockage, adresse, console).

import { useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { MIN_PASSWORD_LENGTH } from '../api/authApi.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { homeFor } from '../auth/roles.js';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { fieldErrorsOf, focusFirstInvalid, RequiredNote, TextField } from '../components/FormField.jsx';
import { SuccessPanel } from '../components/SuccessPanel.jsx';
import { PATHS } from '../paths.js';

// Contrôles immédiats, mêmes règles que l'API, pour éviter un aller-retour.
function validate({ currentPassword, newPassword, confirmation }) {
  const errors = {};
  if (!currentPassword) errors.currentPassword = 'Saisissez votre mot de passe actuel.';
  if (newPassword.length < MIN_PASSWORD_LENGTH) errors.newPassword = `Au moins ${MIN_PASSWORD_LENGTH} caractères.`;
  else if (newPassword === currentPassword) errors.newPassword = "Le nouveau mot de passe doit être différent de l'actuel.";
  if (!errors.newPassword && confirmation !== newPassword) errors.confirmation = 'Les deux saisies ne sont pas identiques.';
  return errors;
}

const EMPTY = { currentPassword: '', newPassword: '', confirmation: '' };

export function ChangePasswordPage() {
  const { status, user, changePassword } = useAuth();
  const location = useLocation();
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  // Imposé ou volontaire : mémorisé dès que la session le signale (elle peut
  // encore être en cours de vérification au premier affichage), et gardé
  // après le changement réussi, qui fait passer mustChangePassword à faux.
  const [forced, setForced] = useState(false);
  if (user?.mustChangePassword && !forced) setForced(true);
  const form = useRef(null);

  if (status === 'loading') return <p role="status">Vérification de la session…</p>;
  if (status !== 'authenticated') {
    return <Navigate to={PATHS.login} replace state={{ from: location.pathname }} />;
  }

  if (done) {
    return (
      <section>
        <h1>Mon mot de passe</h1>
        <SuccessPanel
          id="password-changed-title"
          title="Mot de passe modifié"
          actions={[{ to: homeFor(user.role), label: user.role === 'client' ? 'Aller à mon espace' : 'Aller à la gestion' }]}
        >
          <p>
            Votre nouveau mot de passe est enregistré. Les autres sessions ouvertes avec votre compte (sur un autre
            poste, par exemple) ont été fermées.
          </p>
        </SuccessPanel>
      </section>
    );
  }

  const update = (field) => (event) => setValues((current) => ({ ...current, [field]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      requestAnimationFrame(() => focusFirstInvalid(form.current));
      return;
    }
    setPending(true);
    try {
      await changePassword(values.currentPassword, values.newPassword);
      setValues(EMPTY);
      setDone(true);
    } catch (caught) {
      // Erreurs par champ (mot de passe actuel incorrect…) ou message général.
      const fields = fieldErrorsOf(caught);
      if (Object.keys(fields).length > 0) {
        setErrors(fields);
        requestAnimationFrame(() => focusFirstInvalid(form.current));
      } else {
        setError(caught.message ?? 'Une erreur est survenue, veuillez réessayer.');
      }
      // Pourquoi vider les champs : un mot de passe ne reste pas dans un
      // formulaire après un échec (poste partagé).
      setValues(EMPTY);
    } finally {
      setPending(false);
    }
  }

  return (
    <section>
      <h1>Mon mot de passe</h1>
      {forced ? (
        <p className="notice" role="status">
          Le mot de passe que vous avez reçu au guichet est provisoire. Choisissez maintenant votre propre mot de passe
          pour accéder à votre espace.
        </p>
      ) : (
        <p>Choisissez un nouveau mot de passe. Vous resterez connecté sur ce poste.</p>
      )}
      <p>
        Conseil : une phrase de plusieurs mots est à la fois longue et facile à retenir. Au moins{' '}
        {MIN_PASSWORD_LENGTH} caractères.
      </p>
      {error && <ErrorMessage>{error}</ErrorMessage>}
      <form ref={form} className="entity-form" onSubmit={handleSubmit} noValidate>
        <RequiredNote />
        <TextField id="current-password" label={forced ? 'Mot de passe provisoire' : 'Mot de passe actuel'}
          type="password" autoComplete="current-password" required maxLength={1024}
          value={values.currentPassword} onChange={update('currentPassword')} error={errors.currentPassword} />
        <TextField id="new-password" label="Nouveau mot de passe" type="password" autoComplete="new-password"
          required minLength={MIN_PASSWORD_LENGTH} maxLength={1024}
          value={values.newPassword} onChange={update('newPassword')} error={errors.newPassword} />
        <TextField id="confirm-password" label="Confirmer le nouveau mot de passe" type="password"
          autoComplete="new-password" required maxLength={1024}
          value={values.confirmation} onChange={update('confirmation')} error={errors.confirmation} />
        {/* Désactivé pendant l'envoi : un double clic compterait deux fois. */}
        <button type="submit" className="button-primary" disabled={pending}>
          {pending ? 'Enregistrement…' : 'Enregistrer mon mot de passe'}
        </button>
      </form>
    </section>
  );
}
