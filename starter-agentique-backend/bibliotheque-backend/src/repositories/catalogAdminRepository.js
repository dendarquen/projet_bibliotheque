// Accès SQL en écriture au catalogue (gestion par le bibliothécaire, F3).
//
// Comment : chaque fonction reçoit `db`, le client de la transaction ouverte
// par le service (withTransaction) ; vérifications et écritures se font ainsi
// sur la même photographie de la base, et sont annulées ensemble en cas d'erreur.
// Pourquoi « FOR UPDATE » sur la ligne qu'on va modifier ou supprimer : une
// autre requête simultanée sur le même livre, auteur ou exemplaire attend la
// fin de cette transaction au lieu de travailler sur un état périmé.
// Requêtes paramétrées uniquement (A05).

// --- Catégories --------------------------------------------------------------

export async function categoryExists(db, categoryId) {
  const { rowCount } = await db.query('SELECT 1 FROM categorie WHERE id_categorie = $1 FOR KEY SHARE', [categoryId]);
  return rowCount === 1;
}

// Pourquoi comparer sans casse : « roman » et « Roman » seraient deux entrées
// distinctes pour la contrainte UNIQUE, mais un doublon pour l'utilisateur.
export async function findCategoryIdByName(db, name) {
  const { rows: [row] } = await db.query('SELECT id_categorie FROM categorie WHERE lower(libelle) = lower($1)', [name]);
  return row?.id_categorie;
}

export async function insertCategory(db, name) {
  const { rows: [row] } = await db.query(
    'INSERT INTO categorie (libelle) VALUES ($1) RETURNING id_categorie, libelle',
    [name],
  );
  return row;
}

export async function updateCategory(db, categoryId, name) {
  const { rows: [row] } = await db.query(
    'UPDATE categorie SET libelle = $2 WHERE id_categorie = $1 RETURNING id_categorie, libelle',
    [categoryId, name],
  );
  return row;
}

// --- Auteurs -----------------------------------------------------------------

// Renvoie les identifiants d'auteurs qui existent parmi `ids`.
// Pourquoi FOR KEY SHARE : empêche qu'un auteur soit supprimé pendant qu'on le
// relie au livre (la suppression attendra la fin de cette transaction).
export async function findExistingAuthorIds(db, ids) {
  if (ids.length === 0) return [];
  const { rows } = await db.query(
    'SELECT id_auteur FROM auteur WHERE id_auteur = ANY($1::uuid[]) FOR KEY SHARE',
    [ids],
  );
  return rows.map((row) => row.id_auteur);
}

export async function insertAuthor(db, { lastName, firstName, writingStyle = null }) {
  const { rows: [row] } = await db.query(
    `INSERT INTO auteur (nom, prenom, style_ecriture) VALUES ($1, $2, $3)
     RETURNING id_auteur, prenom, nom, style_ecriture`,
    [lastName, firstName, writingStyle],
  );
  return row;
}

// Pourquoi le CASE : writingStyle absent (undefined) laisse la description
// telle quelle, null l'efface ; un client qui l'ignore ne la perd pas.
export async function updateAuthor(db, authorId, { lastName, firstName, writingStyle }) {
  const { rows: [row] } = await db.query(
    `UPDATE auteur SET nom = $2, prenom = $3,
            style_ecriture = CASE WHEN $4::boolean THEN $5 ELSE style_ecriture END
      WHERE id_auteur = $1
      RETURNING id_auteur, prenom, nom, style_ecriture`,
    [authorId, lastName, firstName, writingStyle !== undefined, writingStyle ?? null],
  );
  return row;
}

export async function lockAuthor(db, authorId) {
  const { rowCount } = await db.query('SELECT 1 FROM auteur WHERE id_auteur = $1 FOR UPDATE', [authorId]);
  return rowCount === 1;
}

export async function authorHasBooks(db, authorId) {
  const { rows: [row] } = await db.query('SELECT EXISTS (SELECT 1 FROM ecrit WHERE id_auteur = $1) AS linked', [authorId]);
  return row.linked;
}

export async function deleteAuthor(db, authorId) {
  await db.query('DELETE FROM auteur WHERE id_auteur = $1', [authorId]);
}

// --- Livres ------------------------------------------------------------------

// ISBN déjà présents parmi les écritures équivalentes d'un même livre.
export async function findExistingIsbns(db, isbns) {
  const { rows } = await db.query('SELECT isbn FROM livre WHERE isbn = ANY($1::varchar[])', [isbns]);
  return rows.map((row) => row.isbn);
}

export async function insertBook(db, { isbn, title, categoryId, summary = null }) {
  await db.query(
    'INSERT INTO livre (isbn, titre, id_categorie, resume) VALUES ($1, $2, $3, $4)',
    [isbn, title, categoryId, summary],
  );
}

export async function lockBook(db, isbn) {
  const { rows: [row] } = await db.query('SELECT retire FROM livre WHERE isbn = $1 FOR UPDATE', [isbn]);
  return row;
}

// Pourquoi le CASE : summary absent (undefined) laisse le résumé tel quel,
// summary null l'efface ; un client qui ignore le résumé ne le perd pas.
export async function updateBook(db, isbn, { title, categoryId, retired, summary }) {
  await db.query(
    `UPDATE livre SET titre = $2, id_categorie = $3, retire = $4,
            resume = CASE WHEN $5::boolean THEN $6 ELSE resume END
      WHERE isbn = $1`,
    [isbn, title, categoryId, retired, summary !== undefined, summary ?? null],
  );
}

// Remplace la liste des auteurs d'un livre (PUT = état complet).
// Pourquoi unnest : une seule requête quel que soit le nombre d'auteurs.
export async function replaceBookAuthors(db, isbn, authorIds) {
  await db.query('DELETE FROM ecrit WHERE isbn = $1', [isbn]);
  if (authorIds.length > 0) {
    await db.query(
      'INSERT INTO ecrit (isbn, id_auteur) SELECT $1, unnest($2::uuid[])',
      [isbn, authorIds],
    );
  }
}

// Un livre est « référencé » s'il a déjà été emprunté (concerne), proposé
// dans une suggestion (associer) ou placé dans une liste de souhaits
// (souhaite, migration 006) : ces historiques doivent être conservés.
export async function bookIsReferenced(db, isbn) {
  const { rows: [row] } = await db.query(
    `SELECT EXISTS (SELECT 1 FROM concerne c JOIN exemplaire x ON x.id_exemplaire = c.id_exemplaire WHERE x.isbn = $1)
         OR EXISTS (SELECT 1 FROM associer WHERE isbn = $1)
         OR EXISTS (SELECT 1 FROM souhaite WHERE isbn = $1) AS referenced`,
    [isbn],
  );
  return row.referenced;
}

// Supprime le livre ; ses exemplaires et liens d'auteurs suivent (CASCADE).
export async function deleteBook(db, isbn) {
  await db.query('DELETE FROM livre WHERE isbn = $1', [isbn]);
}

// --- Exemplaires -------------------------------------------------------------

export async function insertCopy(db, isbn, { copyNumber, publisher }) {
  const { rows: [row] } = await db.query(
    `INSERT INTO exemplaire (isbn, numero_exemplaire, maison_edition) VALUES ($1, $2, $3)
     RETURNING id_exemplaire`,
    [isbn, copyNumber, publisher],
  );
  return row.id_exemplaire;
}

export async function lockCopy(db, copyId) {
  const { rows: [row] } = await db.query('SELECT isbn FROM exemplaire WHERE id_exemplaire = $1 FOR UPDATE', [copyId]);
  return row;
}

export async function updateCopy(db, copyId, { copyNumber, publisher }) {
  await db.query(
    'UPDATE exemplaire SET numero_exemplaire = $2, maison_edition = $3 WHERE id_exemplaire = $1',
    [copyId, copyNumber, publisher],
  );
}

// Un exemplaire déjà emprunté ou réservé (migration 007) garde son
// historique : il ne peut pas être supprimé.
export async function copyHasLoans(db, copyId) {
  const { rows: [row] } = await db.query(
    `SELECT EXISTS (SELECT 1 FROM concerne WHERE id_exemplaire = $1)
         OR EXISTS (SELECT 1 FROM reservation WHERE id_exemplaire = $1) AS loaned`,
    [copyId],
  );
  return row.loaned;
}

export async function deleteCopy(db, copyId) {
  await db.query('DELETE FROM exemplaire WHERE id_exemplaire = $1', [copyId]);
}

// Une copie relue avec sa disponibilité (après création ou modification).
export async function findCopy(db, copyId) {
  const { rows: [row] } = await db.query(
    `SELECT id_exemplaire, numero_exemplaire, maison_edition, disponible, reserve
       FROM exemplaire_disponibilite WHERE id_exemplaire = $1`,
    [copyId],
  );
  return row;
}
