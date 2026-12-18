// Formulaire d'une fiche client (inscription ou modification).
//
// Comment : à la modification, le numéro national n'est PAS prérempli (l'API
// ne le renvoie jamais) ; seul son masque est affiché, et le champ, laissé
// vide, conserve l'ancien numéro. Les erreurs de l'API s'affichent par champ.
// Pourquoi autoComplete="off" sur le numéro national : le navigateur ne doit
// pas le mémoriser ni le proposer sur un poste partagé.
// Pourquoi le libellé « numéro de Registre National » : c'est le nom officiel
// du numéro belge figurant sur la carte d'identité ; « numéro national » seul
// laissait le bibliothécaire deviner de quel numéro il s'agit.
// Confort de saisie (lot C, 2026-12-17) : astérisques et note des champs
// obligatoires, focus sur le premier champ refusé, avertissement avant de
// quitter avec une saisie non enregistrée ; « Annuler » est un bouton
// (onCancel) ou un lien vers la page de départ (cancelTo).

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorMessage } from '../../components/ErrorMessage.jsx';
import { fieldErrorsOf, focusFirstInvalid, RequiredNote, TextField } from '../../components/FormField.jsx';
import { useUnsavedChangesGuard } from '../../hooks/useUnsavedChangesGuard.js';

const EMPTY = { nationalNumber: '', lastName: '', firstName: '', street: '', number: '', postalCode: '', city: '', email: '' };

// onCancel (facultatif) : affiche « Annuler » à côté du bouton d'envoi.
export function ClientForm({ initialClient, submitLabel, onSubmit, onCancel, cancelTo }) {
  const editing = Boolean(initialClient);
  const [values, setValues] = useState(() => ({ ...EMPTY, ...initialClient, nationalNumber: '' }));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const fields = fieldErrorsOf(error);
  const [dirty, setDirty] = useState(false);
  const form = useRef(null);
  useUnsavedChangesGuard(dirty);

  useEffect(() => {
    if (error) focusFirstInvalid(form.current);
  }, [error]);

  const bind = (name) => ({
    value: values[name],
    onChange: (event) => setValues((current) => ({ ...current, [name]: event.target.value })),
    error: fields[name],
  });

  async function handleSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const { nationalNumber, lastName, firstName, street, number, postalCode, city, email } = values;
    const client = { lastName, firstName, street, number, postalCode, city, email };
    // Vide en modification : on n'envoie pas le champ, l'ancien numéro reste.
    if (!editing || nationalNumber.trim()) client.nationalNumber = nationalNumber;
    try {
      // Envoyé avec succès (ci-dessous) : plus rien à perdre en quittant.
      setDirty(false);
      await onSubmit(client);
      // Le numéro saisi est effacé de l'écran dès qu'il a été transmis.
      setValues((current) => ({ ...current, nationalNumber: '' }));
    } catch (caught) {
      setDirty(true);
      setError(caught);
    } finally {
      setPending(false);
    }
  }

  return (
    // onChange remonte de chaque champ : toute frappe marque la saisie modifiée.
    <form className="entity-form" onSubmit={handleSubmit} onChange={() => setDirty(true)} noValidate ref={form}>
      <RequiredNote />
      {error && <ErrorMessage>{error.message}</ErrorMessage>}
      <TextField id="client-last-name" label="Nom" required maxLength={100} autoComplete="off" {...bind('lastName')} />
      <TextField id="client-first-name" label="Prénom" required maxLength={100} autoComplete="off" {...bind('firstName')} />
      <TextField
        id="client-national-number"
        label={editing
          ? `Nouveau numéro de Registre National (actuel : ${initialClient.maskedNationalNumber} ; laisser vide pour le conserver)`
          : 'Numéro de Registre National (11 chiffres, séparateurs acceptés)'}
        required={!editing}
        maxLength={20}
        inputMode="numeric"
        autoComplete="off"
        {...bind('nationalNumber')}
      />
      <TextField id="client-street" label="Rue" required maxLength={150} autoComplete="off" {...bind('street')} />
      <TextField id="client-number" label="Numéro" required maxLength={10} autoComplete="off" {...bind('number')} />
      <TextField id="client-postal-code" label="Code postal" required maxLength={4} inputMode="numeric" autoComplete="off" {...bind('postalCode')} />
      <TextField id="client-city" label="Commune" required maxLength={100} autoComplete="off" {...bind('city')} />
      <TextField id="client-email" label="Adresse e-mail (identifiant de connexion)" type="email" required maxLength={254} autoComplete="off" {...bind('email')} />
      <div className="form-actions">
        <button type="submit" disabled={pending}>
          {pending ? 'Enregistrement…' : submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={() => {
              // Annuler est un choix explicite : pas d'avertissement à suivre.
              setDirty(false);
              onCancel();
            }}
          >
            Annuler
          </button>
        )}
        {cancelTo && <Link to={cancelTo}>Annuler</Link>}
      </div>
    </form>
  );
}
