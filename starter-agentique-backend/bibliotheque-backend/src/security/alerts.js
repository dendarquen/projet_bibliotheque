// Alertes sur les comportements anormaux (audit OWASP du 2026-12-21, 9.2).
//
// Comment : chaque événement écrit au journal passe aussi par cette sentinelle
// (branchée dans createLogger). Elle compte, sur une fenêtre glissante, les
// événements suspects ; quand un seuil est atteint, elle écrit une ligne
// d'ALERTE au niveau `error` : { event: 'alert', alert: '<type>', count, … }.
// Pourquoi seulement le journal (décision de l'humain du 2026-12-21) : rien ne
// sort du serveur ; l'outil de surveillance de l'hébergeur repère ces lignes
// (filtre `event = "alert"`) et prévient un humain.
// Pourquoi un délai de silence par alerte : une attaque produit des milliers
// d'événements ; une alerte toutes les 15 min suffit à prévenir sans noyer.
// Ce que l'alerte ne contient jamais : e-mail, nom, adresse IP, texte saisi.
// Seulement un type, des nombres, une fenêtre et, pour les alertes propres à
// un compte, son identifiant technique (déjà présent dans le journal).
// Limite : compteurs en mémoire, propres à chaque instance de l'API (comme les
// limites de débit) ; ils repartent de zéro à chaque redémarrage.

const MINUTE = 60_000;

const isAccountLockedNow = (entry) =>
  (entry.event === 'login_failure' || entry.event === 'password_change_failure') &&
  (entry.reason === 'account_locked_now' || entry.locked === true);

// Règles par défaut. `perAccount` : un compteur (et un silence) par compte.
export const DEFAULT_ALERT_RULES = Object.freeze([
  {
    alert: 'brute_force_suspected',
    message: 'Rafale d’échecs de connexion : force brute ou bourrage d’identifiants possible.',
    match: (entry) => entry.event === 'login_failure',
    threshold: 20,
    windowMs: 5 * MINUTE,
  },
  {
    alert: 'account_locked',
    message: 'Un compte vient d’être verrouillé après 5 échecs.',
    match: isAccountLockedNow,
    threshold: 1,
    windowMs: 5 * MINUTE,
    perAccount: true,
  },
  {
    // Le téléphone du bibliothécaire est perdu… ou un code a été volé.
    alert: 'recovery_code_used',
    message: 'Un code de secours de double authentification a été utilisé.',
    match: (entry) => entry.event === 'recovery_code_used',
    threshold: 1,
    windowMs: 5 * MINUTE,
    perAccount: true,
  },
  {
    // Activation ou réactivation (après `npm run mfa:reset`) : à confirmer
    // auprès de la personne si personne ne l'a demandée.
    alert: 'mfa_enabled',
    message: 'La double authentification d’un compte a été (ré)activée.',
    match: (entry) => entry.event === 'mfa_enabled',
    threshold: 1,
    windowMs: 5 * MINUTE,
    perAccount: true,
  },
  {
    alert: 'access_denied_burst',
    message: 'Rafale d’accès refusés : quelqu’un essaie des pages ou des actions qui ne lui sont pas permises.',
    match: (entry) => entry.event === 'forbidden' || entry.event === 'origin_rejected',
    threshold: 10,
    windowMs: 5 * MINUTE,
  },
  {
    alert: 'rate_limit_burst',
    message: 'Les limites de débit sont souvent atteintes : robot ou attaque possible.',
    match: (entry) => typeof entry.event === 'string' && entry.event.endsWith('_rate_limited'),
    threshold: 5,
    windowMs: 5 * MINUTE,
  },
  {
    alert: 'server_error_burst',
    message: 'Pic d’erreurs inattendues du serveur.',
    match: (entry) => entry.event === 'unexpected_error' || entry.event === 'unhandled_rejection',
    threshold: 5,
    windowMs: 5 * MINUTE,
  },
]);

export const ALERT_COOLDOWN_MS = 15 * MINUTE;
// Au-delà, les compteurs inactifs sont purgés (mémoire bornée face à une
// attaque sur de très nombreux comptes).
const MAX_TRACKED_KEYS = 1_000;

// `emit(alert, message)` écrit l'alerte ; `now` est remplaçable pour les tests.
export function createAlertMonitor({ emit, rules = DEFAULT_ALERT_RULES, cooldownMs = ALERT_COOLDOWN_MS, now = Date.now }) {
  // clé « règle » ou « règle:compte » → { times: [horodatages], lastAlertAt, suppressed }
  const trackers = new Map();

  function sweep(currentTime) {
    for (const [key, tracker] of trackers) {
      const idle = tracker.times.length === 0 || currentTime - tracker.times.at(-1) > tracker.windowMs;
      if (idle && currentTime - tracker.lastAlertAt >= cooldownMs) trackers.delete(key);
    }
  }

  function observe(entry) {
    // Pourquoi ignorer les alertes : la sentinelle ne doit pas se compter elle-même.
    if (!entry || typeof entry !== 'object' || entry.event === 'alert') return;
    const currentTime = now();
    for (const rule of rules) {
      if (!rule.match(entry)) continue;
      const accountId = rule.perAccount ? entry.accountId ?? null : undefined;
      const key = rule.perAccount ? `${rule.alert}:${accountId}` : rule.alert;
      let tracker = trackers.get(key);
      if (!tracker) {
        if (trackers.size >= MAX_TRACKED_KEYS) sweep(currentTime);
        tracker = { times: [], lastAlertAt: -Infinity, suppressed: 0, windowMs: rule.windowMs };
        trackers.set(key, tracker);
      }
      // Fenêtre glissante : on oublie ce qui est plus vieux que la fenêtre.
      tracker.times.push(currentTime);
      while (tracker.times.length > 0 && currentTime - tracker.times[0] > rule.windowMs) tracker.times.shift();
      if (tracker.times.length < rule.threshold) continue;
      if (currentTime - tracker.lastAlertAt < cooldownMs) {
        // En silence : compté, et signalé dans la prochaine alerte.
        tracker.suppressed += 1;
        continue;
      }
      emit(
        {
          event: 'alert',
          alert: rule.alert,
          count: tracker.times.length,
          windowMinutes: rule.windowMs / MINUTE,
          suppressedSinceLastAlert: tracker.suppressed,
          ...(rule.perAccount ? { accountId } : {}),
        },
        rule.message,
      );
      tracker.lastAlertAt = currentTime;
      tracker.suppressed = 0;
    }
  }

  return { observe };
}
