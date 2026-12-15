// Règles de consultation du catalogue.
//
// Pourquoi une couche service : elle traduit les lignes SQL (noms français du
// MLD) vers les champs du contrat d'API (anglais), et c'est ici que vivra la
// logique du catalogue aux jalons suivants. Les routes ne voient jamais le SQL,
// et le SQL ne voit jamais le format HTTP.

import { countBooks, findAllCategories, findBooksPage } from '../repositories/catalogRepository.js';

export async function listCategories() {
  const rows = await findAllCategories();
  return { items: rows.map((row) => ({ id: row.id_categorie, name: row.libelle })) };
}

// Pourquoi compter puis lire la page : le frontend a besoin du total pour
// afficher le nombre de pages, y compris quand la page demandée est vide
// (au-delà de la dernière).
export async function searchBooks({ search, categoryId, page, pageSize }) {
  const [total, rows] = await Promise.all([
    countBooks({ categoryId, search }),
    findBooksPage({ categoryId, search, limit: pageSize, offset: (page - 1) * pageSize }),
  ]);

  return {
    items: rows.map((row) => ({
      isbn: row.isbn,
      title: row.titre,
      category: row.categorie,
      authors: row.auteurs,
      available: row.disponible,
    })),
    page,
    pageSize,
    total,
  };
}
