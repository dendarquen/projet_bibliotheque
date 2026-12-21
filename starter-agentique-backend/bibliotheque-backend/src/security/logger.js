// Journalisation JSON structurée (A09) avec masquage des champs sensibles.
//
// Pourquoi du JSON (pino) : chaque événement est une ligne lisible par un outil
// de supervision (filtres, alertes sur rafales d'échecs de connexion).
// Pourquoi un masquage AUTOMATIQUE en plus de la discipline : si un développeur
// journalise par erreur un objet contenant un mot de passe, un cookie ou un
// e-mail, la valeur est remplacée avant d'être écrite. Les règles du projet
// interdisent secrets et données personnelles dans les journaux.

import pino from 'pino';

const MASK = '[masqué]';

// Chemins masqués, à la racine et un niveau plus bas (ex. body.password).
const SENSITIVE_KEYS = [
  'password', 'motDePasse', 'mot_de_passe_hash', 'passwordHash',
  'email', 'adresse_mail', 'nationalNumber', 'numero_national',
  'cookie', 'authorization', 'sessionSecret', 'secret', 'token',
  // Mot de passe provisoire d'un nouveau client (jalon 5) : jamais journalisé.
  'temporaryPassword', 'currentPassword', 'newPassword', 'dataEncryptionKey',
  // Clé OpenAI (jalon 6) : ne doit jamais quitter le serveur, ni par le journal.
  'apiKey', 'openaiApiKey',
  // Double authentification (audit 7.2) : clé TOTP et codes de secours.
  'otpauthUri', 'recoveryCodes',
  // Clé des sauvegardes (jalon 8).
  'backupKey', 'backupEncryptionKey',
];
const REDACT_PATHS = [
  ...SENSITIVE_KEYS,
  ...SENSITIVE_KEYS.map((key) => `*.${key}`),
  'req.headers.cookie',
  'req.headers.authorization',
  'res.headers["set-cookie"]',
];

export function createLogger({ level = 'info', destination } = {}) {
  return pino(
    {
      level,
      redact: { paths: REDACT_PATHS, censor: MASK },
      // Pourquoi pas de nom d'hôte ni de PID : inutiles à l'analyse, et le nom
      // de machine renseigne un attaquant qui lirait les journaux.
      base: undefined,
      timestamp: pino.stdTimeFunctions.isoTime,
    },
    destination,
  );
}

// Résumé d'une exception, sans `detail` ni paramètres SQL.
// Pourquoi : un message PostgreSQL de type « Key (email)=(alice@…) already
// exists » placerait une donnée personnelle dans le journal ; on ne garde que
// le type, le code, le message générique et la pile.
export function describeError(error) {
  return {
    type: error?.name,
    code: error?.code,
    message: error?.message,
    stack: error?.stack,
  };
}
