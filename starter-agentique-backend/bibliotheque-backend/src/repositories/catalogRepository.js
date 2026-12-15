// Accès SQL au catalogue (lecture seule).
//
// Pourquoi toutes les requêtes sont paramétrées ($1, $2…) : les valeurs venant
// de l'URL (recherche, catégorie) ne sont jamais concaténées au SQL, ce qui
// rend l'injection SQL impossible par construction (A05, AB13).
// Pourquoi ce module ne contient aucune règle métier : il exécute des requêtes ;
// les choix (pagination, format de réponse) sont faits par le service.

import { getPool } from '../db/pool.js';

export async function findAllCategories() {
  const { rows } = await getPool().query(
    'SELECT id_categorie, libelle FROM categorie ORDER BY libelle',
  );
  return rows;
}

// Transforme un texte libre en motif ILIKE « contient ».
// Pourquoi échapper % et _ : ce sont des jokers de LIKE ; sans échappement, une
// recherche « _ » renverrait tout le catalogue, et « %%%%… » pourrait coûter
// cher à évaluer (A06).
function containsPattern(text) {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

// Filtres communs au comptage et à la page de résultats.
// Pourquoi les livres retirés sont exclus : ils ne sont plus empruntables et ne
// doivent plus apparaître dans le catalogue public.
// La recherche porte sur le titre ET sur le nom des auteurs (prénom, nom, ou
// « prénom nom »), comme attendu par un lecteur qui cherche « Léonie Martel ».
// Pourquoi unaccent() des DEUX côtés (migration 002) : « leonie » doit trouver
// « Léonie », et « Léonie » doit aussi trouver un nom saisi sans accent.
// unaccent ne touche pas aux caractères d'échappement « \ » du motif : la
// neutralisation des jokers % et _ reste valable.
const FILTERS = `
  WHERE NOT l.retire
    AND ($1::smallint IS NULL OR l.id_categorie = $1)
    AND ($2::text IS NULL
         OR unaccent(l.titre) ILIKE unaccent($2)
         OR EXISTS (SELECT 1
                      FROM ecrit ef
                      JOIN auteur af ON af.id_auteur = ef.id_auteur
                     WHERE ef.isbn = l.isbn
                       AND unaccent(af.prenom || ' ' || af.nom) ILIKE unaccent($2)))`;

export async function countBooks({ categoryId, search }) {
  const { rows: [row] } = await getPool().query(
    `SELECT count(*)::int AS total FROM livre l ${FILTERS}`,
    [categoryId ?? null, search ? containsPattern(search) : null],
  );
  return row.total;
}

// Une page de livres avec catégorie, auteurs et disponibilité.
// Pourquoi lire la vue livre_disponibilite : la règle de disponibilité est
// définie une seule fois dans la base (migration 001) au lieu d'être recopiée.
// Pourquoi trier par titre PUIS par ISBN : deux titres identiques doivent
// toujours sortir dans le même ordre, sinon un livre pourrait apparaître sur
// deux pages ou sur aucune.
export async function findBooksPage({ categoryId, search, limit, offset }) {
  const { rows } = await getPool().query(
    `SELECT l.isbn,
            l.titre,
            c.libelle AS categorie,
            d.exemplaires_disponibles > 0 AS disponible,
            COALESCE(array_agg(a.prenom || ' ' || a.nom ORDER BY a.nom, a.prenom)
                     FILTER (WHERE a.id_auteur IS NOT NULL), '{}') AS auteurs
       FROM livre l
       JOIN categorie c ON c.id_categorie = l.id_categorie
       JOIN livre_disponibilite d ON d.isbn = l.isbn
       LEFT JOIN ecrit e ON e.isbn = l.isbn
       LEFT JOIN auteur a ON a.id_auteur = e.id_auteur
       ${FILTERS}
      GROUP BY l.isbn, l.titre, c.libelle, d.exemplaires_disponibles
      ORDER BY l.titre, l.isbn
      LIMIT $3 OFFSET $4`,
    [categoryId ?? null, search ? containsPattern(search) : null, limit, offset],
  );
  return rows;
}
