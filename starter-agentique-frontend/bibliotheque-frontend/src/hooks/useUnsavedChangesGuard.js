// Avertit avant de quitter une page dont la saisie n'est pas enregistrée.
//
// Comment : tant que `dirty` est vrai,
// - fermer ou recharger l'onglet déclenche l'avertissement du navigateur
//   (événement beforeunload) ;
// - un clic sur un lien de l'application qui change de page demande
//   confirmation ; si la personne refuse, le clic est annulé (le Link de React
//   Router ne navigue pas quand l'événement est déjà « defaultPrevented »).
// Pourquoi pas useBlocker de React Router : il n'existe qu'avec un routeur
// « data » (createBrowserRouter) ; l'application utilise BrowserRouter, et en
// changer toucherait toutes les routes et tous les tests.
// Limite connue : le bouton Précédent du navigateur n'est pas intercepté.
// Pourquoi l'écoute en phase de capture sur document : elle passe avant le
// gestionnaire de React (attaché à la racine de l'application).

import { useEffect } from 'react';

export const UNSAVED_MESSAGE = 'Des modifications ne sont pas enregistrées. Quitter cette page quand même ?';

// Clic « ordinaire » (pas Ctrl/Cmd/Maj, pas bouton du milieu) sur un lien
// interne qui mène à une autre adresse que la page actuelle.
function leavingLink(event) {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  // closest n'existe que sur un élément (pas sur un nœud texte, par exemple).
  const link = typeof event.target?.closest === 'function' ? event.target.closest('a[href]') : null;
  if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return null;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  const here = window.location.pathname + window.location.search;
  return url.pathname + url.search === here ? null : link;
}

export function useUnsavedChangesGuard(dirty) {
  useEffect(() => {
    if (!dirty) return undefined;

    function onBeforeUnload(event) {
      event.preventDefault();
      // Requis par certains navigateurs pour afficher l'avertissement.
      event.returnValue = '';
    }

    function onClick(event) {
      if (!leavingLink(event)) return;
      if (!window.confirm(UNSAVED_MESSAGE)) {
        event.preventDefault();
        event.stopPropagation();
      }
    }

    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);
}
