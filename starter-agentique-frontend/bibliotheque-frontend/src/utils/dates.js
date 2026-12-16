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
