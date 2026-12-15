// Navigation entre les pages d'une liste paginée (format du contrat d'API).
// Pourquoi des boutons désactivés aux extrémités plutôt que masqués : la mise
// en page ne « saute » pas, et le lecteur d'écran annonce qu'ils sont inactifs.

export function Pagination({ page, pageSize, total, onPageChange }) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <nav className="pagination" aria-label="Pagination">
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
