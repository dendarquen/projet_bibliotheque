// Navigation entre les pages d'une liste paginée (format du contrat d'API).
// Pourquoi des boutons désactivés aux extrémités plutôt que masqués : la mise
// en page ne « saute » pas, et le lecteur d'écran annonce qu'ils sont inactifs.
// Pourquoi rien du tout s'il n'y a qu'une page (décision du 2026-12-17) :
// « Page 1 sur 1 » et deux boutons inactifs n'apportent rien et encombrent.
// label (facultatif) : nom de la zone pour les lecteurs d'écran. Pourquoi :
// deux paginations sur une même page (catalogue et listes enregistrées)
// doivent porter des noms différents pour être distinguées.

export function Pagination({ page, pageSize, total, onPageChange, label = 'Pagination' }) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (totalPages <= 1 && page <= 1) return null;

  return (
    <nav className="pagination" aria-label={label}>
      <button type="button" onClick={() => onPageChange(page - 1)} disabled={page <= 1}>
        Page précédente
      </button>
      <span aria-current="page">
        Page {page} sur {totalPages}
      </span>
      <button type="button" onClick={() => onPageChange(page + 1)} disabled={page >= totalPages}>
        Page suivante
      </button>
    </nav>
  );
}
