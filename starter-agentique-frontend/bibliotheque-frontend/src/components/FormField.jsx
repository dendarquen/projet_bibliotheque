// Champ de formulaire accessible avec son message d'erreur.
//
// Comment : le libellé est lié au champ (htmlFor/id) ; en cas d'erreur, le
// champ est marqué aria-invalid et relié au message par aria-describedby.
// Pourquoi : un lecteur d'écran annonce alors « invalide » et lit le message
// en arrivant sur le champ (docs/rules/development.md). Les messages viennent
// de l'API (`fields` du contrat) : le serveur reste juge de la validité.
// Champ obligatoire (prop required) : le libellé reçoit la classe « required »,
// qui ajoute un astérisque en CSS. Pourquoi en CSS : l'astérisque n'entre pas
// dans le nom du champ (« Titre », pas « Titre * ») ; l'attribut required
// annonce déjà « obligatoire » au lecteur d'écran.

export function fieldA11y(id, error) {
  return error ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {};
}

const labelClass = (required) => (required ? 'required' : undefined);

// Note en tête de formulaire : explique l'astérisque une fois pour toutes.
export function RequiredNote() {
  return <p className="form-note">Les champs marqués d'un astérisque (*) sont obligatoires.</p>;
}

// Met le focus sur le premier champ en erreur d'un formulaire. Pourquoi : la
// personne arrive directement sur ce qu'il faut corriger, et le lecteur
// d'écran lit le message lié au champ (aria-describedby).
export function focusFirstInvalid(form) {
  form?.querySelector('[aria-invalid="true"]')?.focus();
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
      <label htmlFor={id} className={labelClass(inputProps.required)}>{label}</label>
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
      <label htmlFor={id} className={labelClass(textareaProps.required)}>{label}</label>
      <textarea id={id} {...fieldA11y(id, error)} {...textareaProps} />
      <FieldError id={id} error={error} />
    </div>
  );
}

export function SelectField({ id, label, error, children, ...selectProps }) {
  return (
    <div className="form-field">
      <label htmlFor={id} className={labelClass(selectProps.required)}>{label}</label>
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
