// Remontée des erreurs d'affichage à l'API (F7, contrat : POST /api/client-errors).
//
// Comment : un message court, le chemin de la page (sans paramètres) et
// l'heure. Rien d'autre : ni état de l'écran, ni données de formulaire, ni
// réponse de l'API.
// Pourquoi nettoyer AVANT l'envoi : un message d'erreur peut contenir par
// accident un e-mail ou un numéro national ; il ne doit pas quitter le
// navigateur (l'API le nettoie de nouveau, sans faire confiance au client).
// Pourquoi limiter le nombre d'envois : une erreur répétée en boucle ne doit
// ni inonder l'API ni épuiser sa limite de débit.

import { http } from './httpClient.js';

const MAX_REPORTS_PER_PAGE_LOAD = 5;
const MAX_MESSAGE_LENGTH = 500;
const sent = new Set();

// Mêmes règles que le serveur (src/security/scrubText.js du backend).
export function scrubText(text) {
  return String(text)
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, '[e-mail]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]')
    .replace(/\d(?:[\d .\-/]{4,}\d)/g, '[nombre]')
    .replace(/[\u0000-\u001f\u007f]/g, ' ');
}

// Construit le rapport ; `error` peut être une Error ou n'importe quelle valeur
// rejetée. Renvoie null s'il n'y a rien d'utile à signaler.
export function buildReport(error, { pathname = window.location.pathname, now = new Date() } = {}) {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? '');
  const message = scrubText(raw).trim().slice(0, MAX_MESSAGE_LENGTH);
  if (!message) return null;
  // Chemin seul, réduit aux caractères acceptés par l'API ; un ISBN ou un
  // identifiant dans le chemin est masqué comme dans le message.
  const page = scrubText(pathname).replace(/[^A-Za-z0-9/_.%~-]/g, '').slice(0, 200) || '/';
  return { message, page: page.startsWith('/') ? page : `/${page}`, timestamp: now.toISOString() };
}

// Envoie le rapport, sans jamais lever d'erreur : signaler une panne ne doit
// pas en provoquer une autre (ni boucle si l'envoi échoue).
export async function reportError(error, options) {
  try {
    const report = buildReport(error, options);
    if (!report) return;
    const key = `${report.page}|${report.message}`;
    if (sent.has(key) || sent.size >= MAX_REPORTS_PER_PAGE_LOAD) return;
    sent.add(key);
    await http.post('/client-errors', report);
  } catch {
    // Volontairement ignoré (voir ci-dessus).
  }
}

// Erreurs JavaScript hors rendu React (gestionnaires d'événements, promesses
// non rattrapées). Pourquoi : l'Error Boundary ne voit que les erreurs de rendu.
export function installGlobalErrorReporting(target = window) {
  target.addEventListener('error', (event) => reportError(event.error ?? event.message));
  target.addEventListener('unhandledrejection', (event) => {
    // Une requête annulée volontairement (changement de page) n'est pas une panne.
    if (event.reason?.name === 'AbortError') return;
    reportError(event.reason);
  });
}

// Réservé aux tests : remet à zéro le compteur d'envois.
export function resetReportedErrorsForTests() {
  sent.clear();
}
