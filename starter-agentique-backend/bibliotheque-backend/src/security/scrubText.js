// Effacement des données personnelles probables dans un texte libre.
//
// Pourquoi : les messages d'erreur remontés par le navigateur (F7) sont écrits
// par du code client et peuvent contenir, par accident, une adresse e-mail, un
// numéro national ou un identifiant collé dans un message. Le journal ne doit
// jamais en contenir (règle du projet, A09, RGPD) : on les remplace AVANT
// d'écrire. Même règle que côté frontend (errorReporter.js), appliquée de
// nouveau ici car on ne fait jamais confiance au client.

const PATTERNS = [
  // Adresses e-mail.
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, '[e-mail]'],
  // Identifiants UUID (clients, emprunts) : pseudonymes, mais inutiles ici.
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]'],
  // Suites de 6 chiffres ou plus, séparateurs compris (numéro national
  // 99.13.01-001.05, téléphone, numéro de compte…).
  [/\d(?:[\d .\-/]{4,}\d)/g, '[nombre]'],
];

export function scrubText(text) {
  let result = String(text);
  for (const [pattern, replacement] of PATTERNS) result = result.replace(pattern, replacement);
  // Caractères de contrôle retirés : une ligne de journal ne doit pas pouvoir
  // être coupée ou falsifiée par un retour à la ligne injecté.
  return result.replace(/[\u0000-\u001f\u007f]/g, ' ');
}
