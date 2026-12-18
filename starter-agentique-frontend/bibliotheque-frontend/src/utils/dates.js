// Dates calendaires AAAA-MM-JJ (format du contrat d'API).
//
// Pourquoi ne jamais passer par toISOString() : il convertit en UTC ; en
// Belgique, peu après minuit, « aujourd'hui » deviendrait « hier ».

// Date du jour dans le fuseau du navigateur, au format AAAA-MM-JJ.
// Le format suédois (sv-SE) est justement AAAA-MM-JJ.
export function todayIso(now = new Date()) {
  return now.toLocaleDateString('sv-SE');
}

// « 2026-12-15 » → « 15/12/2026 » pour l'affichage ; null → texte de repli.
export function formatDate(iso, fallback = '—') {
  if (!iso) return fallback;
  const [year, month, day] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('fr-BE').format(new Date(year, month - 1, day));
}

// Instant ISO 8601 (ex. « 2026-12-14T14:03:00Z ») → date et heure locales.
// Pourquoi l'heure locale : le quota se compte à l'heure près ; le client doit
// lire l'heure de chez lui, pas l'heure UTC envoyée par l'API.
export function formatDateTime(iso, fallback = '—') {
  if (!iso) return fallback;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return fallback;
  return new Intl.DateTimeFormat('fr-BE', { dateStyle: 'long', timeStyle: 'short' }).format(date);
}

// Instant ISO → jour local AAAA-MM-JJ, ou null si la date est illisible.
// Pourquoi le jour local : deux demandes faites le même soir en Belgique
// doivent tomber dans le même groupe, même si l'une est déjà « demain » en UTC.
export function localDayKey(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('sv-SE');
}

// Instant ISO → « Aujourd'hui », « Hier » ou « lundi 15 décembre » (l'année
// n'est ajoutée que si elle diffère de l'année en cours).
// Pourquoi des mots plutôt qu'une date : « Hier » se lit d'un coup d'œil,
// sans calcul mental (charge cognitive réduite).
export function formatDayLabel(iso, now = new Date()) {
  const key = localDayKey(iso);
  if (!key) return '—';
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (key === todayIso(now)) return "Aujourd'hui";
  if (key === todayIso(yesterday)) return 'Hier';
  const date = new Date(iso);
  const options = { weekday: 'long', day: 'numeric', month: 'long' };
  if (date.getFullYear() !== now.getFullYear()) options.year = 'numeric';
  const label = new Intl.DateTimeFormat('fr-BE', options).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// Instant ISO → heure locale à la française, « 9 h 05 ».
// Pourquoi construite à la main : Intl donne « 09:05 », moins naturel en
// français courant.
export function formatTime(iso, fallback = '—') {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return fallback;
  return `${date.getHours()} h ${String(date.getMinutes()).padStart(2, '0')}`;
}
