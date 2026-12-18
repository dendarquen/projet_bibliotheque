// Champ de recherche « pendant la frappe », commun à toutes les listes.
//
// Comment : la recherche part 400 ms après la dernière touche (ou tout de
// suite avec Entrée) ; « Effacer » vide le champ, relance la liste complète
// et replace le curseur dans le champ.
// Pourquoi attendre 400 ms : une requête par pause de frappe, pas une par
// caractère ; l'API reste ménagée et la liste ne clignote pas à chaque lettre.
// Pourquoi Entrée ne soumet pas le formulaire englobant : ce champ peut vivre
// dans un autre formulaire (emprunt) ; Entrée doit chercher, pas enregistrer.
// onSearch(texte, { commit }) : commit vaut true pour une recherche voulue
// (Entrée, Effacer) et false pendant la frappe. Pourquoi : les pages ajoutent
// alors une étape à l'historique seulement pour une recherche voulue ; le
// bouton Précédent ne rejoue pas chaque pause de frappe.
// Valeur venue de l'URL (bouton Précédent, lien partagé) : elle remplace la
// saisie, sauf si elle correspond déjà à ce qui est tapé (sinon l'espace en
// fin de saisie serait effacé pendant la frappe).

import { useEffect, useRef, useState } from 'react';

export const SEARCH_DELAY_MS = 400;

// clearLabel : libellé du bouton d'effacement (ex. « Afficher tous les auteurs »).
// onTextChange (facultatif) : reçoit chaque saisie, avant le délai ; utile à
// un filtre voisin qui doit reprendre le texte tapé mais pas encore cherché.
export function SearchField({
  id, label, value = '', onSearch, onTextChange, maxLength = 100, autoComplete = 'off', clearLabel = 'Effacer',
}) {
  const [text, setText] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  const input = useRef(null);
  const timer = useRef(null);

  if (lastValue !== value) {
    setLastValue(value);
    if (value !== text.trim()) {
      setText(value);
      onTextChange?.(value);
    }
  }

  // Une recherche en attente ne doit pas partir après la fermeture de l'écran.
  useEffect(() => () => clearTimeout(timer.current), []);

  function searchNow(next) {
    clearTimeout(timer.current);
    onSearch(next.trim(), { commit: true });
  }

  function handleChange(event) {
    const next = event.target.value;
    setText(next);
    onTextChange?.(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onSearch(next.trim(), { commit: false }), SEARCH_DELAY_MS);
  }

  function clear() {
    setText('');
    onTextChange?.('');
    searchNow('');
    input.current?.focus();
  }

  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        ref={input}
        type="search"
        maxLength={maxLength}
        autoComplete={autoComplete}
        value={text}
        onChange={handleChange}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            searchNow(text);
          }
        }}
      />
      {/* Seulement si une recherche est saisie : des espaces seuls ne
          cherchent rien (l'API les ignore), il n'y aurait rien à effacer. */}
      {text.trim() !== '' && (
        <button type="button" onClick={clear}>
          {clearLabel}
        </button>
      )}
    </>
  );
}
