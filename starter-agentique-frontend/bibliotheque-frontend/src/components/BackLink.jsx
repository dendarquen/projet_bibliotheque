// Lien « ← Retour : <page appelante> », affiché en haut de chaque page.
//
// Comment : à chaque changement de page, on retient le chemin de la page
// appelante et le nombre de pas pour y revenir. Au clic, on recule d'autant
// dans l'historique de l'onglet (comme le bouton Précédent) : la page revient
// telle qu'on l'a laissée, recherche et numéro de page compris.
// Sans page appelante (adresse tapée, favori, nouvel onglet), le lien mène à
// la page parente du fil d'Ariane ; sur l'accueil, il n'apparaît pas.
//
// Pourquoi une note dans history.state (décision du 2026-12-18) : après F5, la
// mémoire de React est vide, mais l'historique de l'onglet survit ; la note
// permet d'y retrouver la page appelante. Rien n'est écrit dans
// localStorage/sessionStorage, la note disparaît avec l'onglet, et elle ne
// contient qu'un chemin (jamais le texte d'une recherche : un numéro de
// Registre National n'y entre donc pas, docs/rules/security.md).
// Pourquoi la note est vérifiée : tout ce qui vient du navigateur peut être
// modifié ; une note invalide est ignorée et l'on retombe sur la page parente.
// Confidentialité : le libellé vient de la liste fixe des pages (jamais le
// nom d'un client ou d'un livre).

import { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { isKnownPage, pageLabel, parentPath } from '../navigation/breadcrumbs.js';

// Nom de la note, propre à l'application pour ne pas gêner React Router, qui
// range ses propres repères dans le même history.state.
const NOTE = 'bibliothequeRetour';
// Garde-fou : au-delà, on considère la note comme invalide.
const MAX_STEPS = 50;

// Lit et vérifie la note de l'entrée d'historique courante.
function readNote() {
  const note = window.history.state?.[NOTE];
  const valid = note && isKnownPage(note.from) && Number.isInteger(note.steps) && note.steps >= 1 && note.steps <= MAX_STEPS;
  return valid ? { from: note.from, steps: note.steps } : null;
}

// Ajoute la note à l'entrée courante sans changer d'adresse ni recharger.
function writeNote(note) {
  window.history.replaceState({ ...window.history.state, [NOTE]: note }, '');
}

// Calcule la page appelante de la page affichée, d'après la précédente.
// - PUSH (lien suivi) : l'appelante est la page d'avant, à un pas ; si l'on
//   reste sur la même page (nouvelle recherche), on garde l'appelante d'avant,
//   un pas plus loin, pour ne pas proposer « Retour : Catalogue » au catalogue.
// - REPLACE (adresse remplacée, ex. après connexion) : même appelante.
// - POP (Précédent/Suivant, F5, première page) : on reprend ce qu'on avait
//   calculé pour cette entrée ; sinon (après F5) on relit la note.
function nextNote(previous, type, location, known) {
  const { key, pathname } = location;
  if (!previous || type === 'POP') return known.has(key) ? known.get(key) : readNote();
  if (type === 'REPLACE') return previous.note;
  // Page d'avant inconnue (« Page introuvable ») : pas de retour vers elle.
  if (previous.pathname !== pathname) return isKnownPage(previous.pathname) ? { from: previous.pathname, steps: 1 } : null;
  return previous.note && previous.note.steps < MAX_STEPS ? { ...previous.note, steps: previous.note.steps + 1 } : null;
}

export function BackLink() {
  const location = useLocation();
  const type = useNavigationType();
  const navigate = useNavigate();
  // Mémoire de la page affichée : { key, pathname, note }.
  const current = useRef(null);
  // Appelante déjà calculée pour chaque entrée d'historique visitée (clé →
  // note) : un retour arrière la retrouve sans relire le navigateur. Mémoire
  // vive seulement, perdue au F5 (c'est alors la note qui prend le relais).
  const known = useRef(new Map());

  // Calcul fait pendant l'affichage (une seule fois par entrée d'historique,
  // repérée par sa clé) : le bon lien apparaît dès le premier rendu.
  if (current.current?.key !== location.key) {
    const note = nextNote(current.current, type, location, known.current);
    known.current.set(location.key, note);
    current.current = { key: location.key, pathname: location.pathname, note };
  }
  const { note } = current.current;

  // L'écriture dans l'historique se fait après l'affichage (effet de bord).
  useEffect(() => {
    if (note) writeNote(note);
  }, [location.key, note]);

  if (note) {
    function goBack(event) {
      // Ctrl+clic ou clic du milieu : laisser le navigateur ouvrir un onglet.
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(-note.steps);
    }
    return (
      <Link to={note.from} className="back-link" onClick={goBack}>
        Retour : {pageLabel(note.from)}
      </Link>
    );
  }

  const parent = parentPath(location.pathname);
  if (!parent) return null;
  return (
    <Link to={parent} className="back-link">
      Retour : {pageLabel(parent)}
    </Link>
  );
}
