// Accès SQL au catalogue en lecture : catégories, livres, auteurs, exemplaires.
//
// Pourquoi toutes les requêtes sont paramétrées ($1, $2…) : les valeurs venant
// de l'URL (recherche, catégorie) ne sont jamais concaténées au SQL, ce qui
// rend l'injection SQL impossible par construction (A05, AB13).
// Pourquoi ce module ne contient aucune règle métier : il exécute des requêtes ;
// les choix (pagination, format de réponse, droits) sont faits par le service.
// Pourquoi un paramètre `db` facultatif : le service relit un livre DANS la
// transaction qui vient de l'écrire (client de transaction) ; sinon le pool.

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
  return text ? `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%` : null;
}

// Filtres communs au comptage et à la page de résultats.
// Pourquoi les livres retirés sont exclus par défaut : ils ne sont plus
// empruntables et ne doivent plus apparaître dans le catalogue public ; seul le
// bibliothécaire les demande ($3 = true), pour pouvoir les remettre en service.
// La recherche porte sur le titre ET sur le nom des auteurs (prénom, nom, ou
// « prénom nom »), comme attendu par un lecteur qui cherche « Léonie Martel ».
// Pourquoi unaccent() des DEUX côtés (migration 002) : « leonie » doit trouver
// « Léonie », et « Léonie » doit aussi trouver un nom saisi sans accent.
// unaccent ne touche pas aux caractères d'échappement « \ » du motif : la
// neutralisation des jokers % et _ reste valable.
const BOOK_FILTERS = `
  WHERE ($3::boolean OR NOT l.retire)
    AND ($1::smallint IS NULL OR l.id_categorie = $1)
    AND ($2::text IS NULL
         OR unaccent(l.titre) ILIKE unaccent($2)
         OR EXISTS (SELECT 1
                      FROM ecrit ef
                      JOIN auteur af ON af.id_auteur = ef.id_auteur
                     WHERE ef.isbn = l.isbn
                       AND unaccent(af.prenom || ' ' || af.nom) ILIKE unaccent($2)))`;

function bookFilterValues({ categoryId, search, includeRetired }) {
  return [categoryId ?? null, containsPattern(search), Boolean(includeRetired)];
}

export async function countBooks(criteria) {
  const { rows: [row] } = await getPool().query(
    `SELECT count(*)::int AS total FROM livre l ${BOOK_FILTERS}`,
    bookFilterValues(criteria),
  );
  return row.total;
}

// Une page de livres avec catégorie, auteurs et disponibilité.
// Pourquoi lire la vue livre_disponibilite : la règle de disponibilité est
// définie une seule fois dans la base (migration 001) au lieu d'être recopiée.
// Pourquoi trier par titre PUIS par ISBN : deux titres identiques doivent
// toujours sortir dans le même ordre, sinon un livre pourrait apparaître sur
// deux pages ou sur aucune.
export async function findBooksPage({ limit, offset, ...criteria }) {
  const { rows } = await getPool().query(
    `SELECT l.isbn,
            l.titre,
            l.retire,
            c.libelle AS categorie,
            d.exemplaires_disponibles > 0 AS disponible,
            COALESCE(array_agg(a.prenom || ' ' || a.nom ORDER BY a.nom, a.prenom)
                     FILTER (WHERE a.id_auteur IS NOT NULL), '{}') AS auteurs
       FROM livre l
       JOIN categorie c ON c.id_categorie = l.id_categorie
       JOIN livre_disponibilite d ON d.isbn = l.isbn
       LEFT JOIN ecrit e ON e.isbn = l.isbn
       LEFT JOIN auteur a ON a.id_auteur = e.id_auteur
       ${BOOK_FILTERS}
      GROUP BY l.isbn, l.titre, l.retire, c.libelle, d.exemplaires_disponibles
      ORDER BY l.titre, l.isbn
      LIMIT $4 OFFSET $5`,
    [...bookFilterValues(criteria), limit, offset],
  );
  return rows;
}

// Détail d'un livre, retiré ou non (le service décide qui peut le voir).
// Pourquoi json_agg : les auteurs arrivent déjà structurés { id, prénom, nom },
// en une seule requête, sans requête supplémentaire par auteur.
export async function findBookByIsbn(isbn, db = getPool()) {
  const { rows: [row] } = await db.query(
    `SELECT l.isbn,
            l.titre,
            l.retire,
            l.resume,
            c.id_categorie,
            c.libelle AS categorie,
            d.exemplaires_total::int AS exemplaires_total,
            d.exemplaires_disponibles::int AS exemplaires_disponibles,
            COALESCE(json_agg(json_build_object('id', a.id_auteur, 'firstName', a.prenom, 'lastName', a.nom)
                              ORDER BY a.nom, a.prenom)
                     FILTER (WHERE a.id_auteur IS NOT NULL), '[]') AS auteurs
       FROM livre l
       JOIN categorie c ON c.id_categorie = l.id_categorie
       JOIN livre_disponibilite d ON d.isbn = l.isbn
       LEFT JOIN ecrit e ON e.isbn = l.isbn
       LEFT JOIN auteur a ON a.id_auteur = e.id_auteur
      WHERE l.isbn = $1
      GROUP BY l.isbn, l.titre, l.retire, l.resume, c.id_categorie, c.libelle, d.exemplaires_total, d.exemplaires_disponibles`,
    [isbn],
  );
  return row;
}

// Exemplaires d'un livre avec leur disponibilité (vue exemplaire_disponibilite).
export async function findCopiesByIsbn(isbn) {
  const { rows } = await getPool().query(
    `SELECT id_exemplaire, numero_exemplaire, maison_edition, disponible, reserve
       FROM exemplaire_disponibilite
      WHERE isbn = $1
      ORDER BY numero_exemplaire`,
    [isbn],
  );
  return rows;
}

const AUTHOR_FILTER = `WHERE ($1::text IS NULL OR unaccent(prenom || ' ' || nom) ILIKE unaccent($1))`;

export async function countAuthors({ search }) {
  const { rows: [row] } = await getPool().query(
    `SELECT count(*)::int AS total FROM auteur ${AUTHOR_FILTER}`,
    [containsPattern(search)],
  );
  return row.total;
}

// Tri nom, prénom, puis identifiant : ordre stable entre deux pages (homonymes).
// Fiche d'un auteur : son identité et sa description.
export async function findAuthorById(authorId) {
  const { rows: [row] } = await getPool().query(
    'SELECT id_auteur, prenom, nom, style_ecriture FROM auteur WHERE id_auteur = $1',
    [authorId],
  );
  return row;
}

// Livres d'un auteur présents au catalogue (non retirés), triés par titre,
// avec leur disponibilité (vue livre_disponibilite).
// Pourquoi exclure les livres retirés : pour le public, ils n'existent plus
// (leur fiche répond 404) ; la liste ne doit pas mener à une impasse.
export async function findBooksByAuthor(authorId) {
  const { rows } = await getPool().query(
    `SELECT l.isbn, l.titre, c.libelle AS categorie, d.exemplaires_disponibles > 0 AS disponible
       FROM ecrit e
       JOIN livre l ON l.isbn = e.isbn
       JOIN categorie c ON c.id_categorie = l.id_categorie
       JOIN livre_disponibilite d ON d.isbn = l.isbn
      WHERE e.id_auteur = $1 AND NOT l.retire
      ORDER BY l.titre, l.isbn`,
    [authorId],
  );
  return rows;
}

export async function findAuthorsPage({ search, limit, offset }) {
  const { rows } = await getPool().query(
    `SELECT id_auteur, prenom, nom FROM auteur ${AUTHOR_FILTER}
      ORDER BY nom, prenom, id_auteur
      LIMIT $2 OFFSET $3`,
    [containsPattern(search), limit, offset],
  );
  return rows;
}
