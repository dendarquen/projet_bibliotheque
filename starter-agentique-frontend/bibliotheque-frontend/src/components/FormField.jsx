// Champ de formulaire accessible avec son message d'erreur.
//
// Comment : le libellé est lié au champ (htmlFor/id) ; en cas d'erreur, le
// champ est marqué aria-invalid et relié au message par aria-describedby.
// Pourquoi : un lecteur d'écran annonce alors « invalide » et lit le message
// en arrivant sur le champ (docs/rules/development.md). Les messages viennent
// de l'API (`fields` du contrat) : le serveur reste juge de la validité.

export function fieldA11y(id, error) {
  return error ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {};
}

export function FieldError({ id, error }) {
  if (!error) return null;
  return (
    <p id={`${id}-error`} className="field-error">
      {error}
    </p>
  );
}

export function TextField({ id, label, error, ...inputProps }) {
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} {...fieldA11y(id, error)} {...inputProps} />
      <FieldError id={id} error={error} />
    </div>
  );
}

// Zone de texte sur plusieurs lignes (résumé d'un livre…), mêmes règles
// d'accessibilité que TextField.
export function TextAreaField({ id, label, error, ...textareaProps }) {
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <textarea id={id} {...fieldA11y(id, error)} {...textareaProps} />
      <FieldError id={id} error={error} />
    </div>
  );
}

export function SelectField({ id, label, error, children, ...selectProps }) {
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <select id={id} {...fieldA11y(id, error)} {...selectProps}>
        {children}
      </select>
      <FieldError id={id} error={error} />
    </div>
  );
}

// Erreurs par champ d'une ApiError 400 ; objet vide sinon.
export function fieldErrorsOf(error) {
  return error?.code === 'VALIDATION_ERROR' && error.fields ? error.fields : {};
}
