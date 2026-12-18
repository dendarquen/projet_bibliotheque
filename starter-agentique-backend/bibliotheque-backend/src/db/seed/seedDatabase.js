// Insère le jeu de données fictif (dataset.js) dans une base déjà migrée.
//
// Deux modes :
// - normal : RELANÇABLE sans doublon. Chaque ligne a une clé stable (UUID
//   déterministe, ISBN, e-mail…) et « ON CONFLICT DO NOTHING » ignore ce qui
//   existe déjà ;
// - reset : vide d'abord toutes les tables métier, pour repartir d'une base
//   propre (et de dates relatives recalculées au jour même).
// Pourquoi une seule transaction : en cas d'erreur au milieu, la base n'est
// jamais à moitié remplie.

import { createHash } from 'node:crypto';
import pg from 'pg';
import { createFieldCrypto } from '../../security/fieldCrypto.js';
import { hashPassword } from '../../security/password.js';
import {
  AUTHORS, BOOKS, CATEGORIES, CLIENTS, LIBRARIAN_EMAIL, LOANS, SUGGESTIONS, SUMMARIES, WISHLISTS, WRITING_STYLES, isbnFor,
} from './dataset.js';

// UUID déterministe dérivé d'un nom (ex. « auteur:martel »).
// Pourquoi : relancer le seed doit retrouver EXACTEMENT les mêmes identifiants,
// sans quoi ON CONFLICT ne verrait pas les doublons. Format UUID valide
// (version 8 « définie par l'application », variante RFC 9562).
export function seedUuid(name) {
  const hex = createHash('sha256').update(`bibliotheque-seed:${name}`).digest('hex');
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// Ordre sans importance grâce à CASCADE ; RESTART IDENTITY remet les compteurs
// (id_categorie, id_suggestion, numéros d'emprunt) à zéro pour un résultat
// identique d'une remise à zéro à l'autre.
const RESET_SQL = `
  TRUNCATE reservation, souhaite, liste_souhaits, associer, suggestions, concerne, emprunt, compte, exemplaire, ecrit,
           livre, auteur, categorie, client, session
  RESTART IDENTITY CASCADE`;

async function seedCategories(db) {
  for (const libelle of CATEGORIES) {
    await db.query('INSERT INTO categorie (libelle) VALUES ($1) ON CONFLICT (libelle) DO NOTHING', [libelle]);
  }
  const { rows } = await db.query('SELECT id_categorie, libelle FROM categorie');
  return new Map(rows.map((row) => [row.libelle, row.id_categorie]));
}

async function seedAuthors(db) {
  for (const [key, author] of Object.entries(AUTHORS)) {
    // Pourquoi DO UPDATE … WHERE style_ecriture IS NULL : relancé sur une base
    // créée avant la migration 005, le seed complète les descriptions
    // manquantes sans écraser celles que le bibliothécaire aurait modifiées.
    await db.query(
      `INSERT INTO auteur (id_auteur, nom, prenom, style_ecriture) VALUES ($1, $2, $3, $4)
       ON CONFLICT (id_auteur) DO UPDATE SET style_ecriture = EXCLUDED.style_ecriture
       WHERE auteur.style_ecriture IS NULL`,
      [seedUuid(`auteur:${key}`), author.nom, author.prenom, WRITING_STYLES[key]],
    );
  }
}

// Livres, liens d'écriture et exemplaires. Les livres sont tous insérés NON
// retirés : le retrait est appliqué après les emprunts (voir retireBooks).
async function seedBooks(db, categoryIds) {
  for (const book of BOOKS) {
    const isbn = isbnFor(book.n);
    // Pourquoi DO UPDATE … WHERE resume IS NULL : relancé sur une base créée
    // avant la migration 004, le seed complète les résumés manquants, sans
    // jamais écraser un résumé que le bibliothécaire aurait modifié.
    await db.query(
      `INSERT INTO livre (isbn, titre, id_categorie, resume) VALUES ($1, $2, $3, $4)
       ON CONFLICT (isbn) DO UPDATE SET resume = EXCLUDED.resume WHERE livre.resume IS NULL`,
      [isbn, book.titre, categoryIds.get(book.categorie), SUMMARIES[book.n]],
    );
    for (const authorKey of book.auteurs) {
      await db.query('INSERT INTO ecrit (isbn, id_auteur) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
        isbn,
        seedUuid(`auteur:${authorKey}`),
      ]);
    }
    for (let copy = 1; copy <= book.copies; copy += 1) {
      await db.query(
        `INSERT INTO exemplaire (id_exemplaire, numero_exemplaire, maison_edition, isbn)
         VALUES ($1, $2, 'Éditions Imaginaires', $3) ON CONFLICT DO NOTHING`,
        [seedUuid(`exemplaire:${book.n}:${copy}`), copy, isbn],
      );
    }
  }
}

// Clients (numéro national chiffré + empreinte) et leurs comptes.
// Pourquoi passer par fieldCrypto même pour des données fictives : la base doit
// contenir exactement ce que l'API produira, sinon les écrans du jalon 5
// échoueraient à déchiffrer les fiches de démonstration.
async function seedClientsAndAccounts(db, { encryptionKey, accountPassword }) {
  const crypto = createFieldCrypto(encryptionKey);
  // Un seul haché, réutilisé pour tous les comptes. Pourquoi : Argon2id est
  // volontairement lent, et tous ces comptes fictifs partagent le même mot de
  // passe. En production, chaque compte a son propre haché (et donc son propre
  // sel), produit lors de la définition de son mot de passe.
  const passwordHash = await hashPassword(accountPassword);

  for (const [key, client] of Object.entries(CLIENTS)) {
    const clientId = seedUuid(`client:${key}`);
    await db.query(
      `INSERT INTO client (id_client, numero_national_chiffre, numero_national_empreinte, nom, prenom,
                           rue, numero, code_postal, commune, adresse_mail)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT DO NOTHING`,
      [
        clientId, crypto.encrypt(client.numeroNational), crypto.fingerprint(client.numeroNational),
        client.nom, client.prenom, client.rue, client.numero, client.codePostal, client.commune, client.email,
      ],
    );
    await db.query(
      `INSERT INTO compte (email, mot_de_passe_hash, role, id_client)
       VALUES ($1, $2, 'client', $3) ON CONFLICT DO NOTHING`,
      [client.email, passwordHash, clientId],
    );
  }
  await db.query(
    `INSERT INTO compte (email, mot_de_passe_hash, role) VALUES ($1, $2, 'bibliothecaire') ON CONFLICT DO NOTHING`,
    [LIBRARIAN_EMAIL, passwordHash],
  );
}

// Emprunts et lignes Concerne.
// Pourquoi n'insérer les lignes Concerne que pour un emprunt NOUVEAU : le
// déclencheur qui refuse le prêt d'un livre retiré s'exécute AVANT la
// détection de conflit ; rejouer ces lignes ferait échouer une relance.
async function seedLoans(db) {
  for (const loan of LOANS) {
    const { rowCount } = await db.query(
      `INSERT INTO emprunt (id_emprunt, date_emprunt, id_client)
       VALUES ($1, current_date - $2::int, $3) ON CONFLICT DO NOTHING`,
      [seedUuid(`emprunt:${loan.key}`), loan.daysAgo, seedUuid(`client:${loan.client}`)],
    );
    if (rowCount === 0) continue;

    for (const item of loan.items) {
      await db.query(
        `INSERT INTO concerne (id_emprunt, id_exemplaire, date_retour)
         VALUES ($1, $2, current_date - $3::int)`,
        [seedUuid(`emprunt:${loan.key}`), seedUuid(`exemplaire:${item.book}:${item.copy}`), item.returnedDaysAgo ?? null],
      );
    }
  }
}

async function retireBooks(db) {
  const retired = BOOKS.filter((book) => book.retire).map((book) => isbnFor(book.n));
  await db.query('UPDATE livre SET retire = true WHERE isbn = ANY($1)', [retired]);
}

// Suggestions et liens Associer.
// Pourquoi ignorer un client qui a déjà des suggestions : leur clé est un
// entier généré par la base, sans clé naturelle pour détecter un doublon.
// Une remise à zéro (--reset) les régénère avec des dates relatives à jour.
async function seedSuggestions(db) {
  for (const clientKey of new Set(SUGGESTIONS.map((suggestion) => suggestion.client))) {
    const clientId = seedUuid(`client:${clientKey}`);
    const { rowCount } = await db.query('SELECT 1 FROM suggestions WHERE id_client = $1 LIMIT 1', [clientId]);
    if (rowCount > 0) continue;

    for (const suggestion of SUGGESTIONS.filter((entry) => entry.client === clientKey)) {
      // Date fixe (at) si fournie, sinon relative à maintenant (hoursAgo).
      // Pourquoi COALESCE en SQL : une seule requête pour les deux cas.
      const { rows: [inserted] } = await db.query(
        `INSERT INTO suggestions (date_heure, nombre_demande_suggestion, id_client)
         VALUES (COALESCE($4::timestamptz, now() - make_interval(hours => $1)), $2, $3)
         RETURNING id_suggestion`,
        [suggestion.hoursAgo ?? 0, suggestion.attempt, clientId, suggestion.at ?? null],
      );
      for (const bookNumber of suggestion.books) {
        await db.query('INSERT INTO associer (id_suggestion, isbn) VALUES ($1, $2)', [
          inserted.id_suggestion,
          isbnFor(bookNumber),
        ]);
      }
    }
  }
}

// Listes de souhaits et leurs livres (Souhaite), rang = ordre du dataset.
// Pourquoi ON CONFLICT DO NOTHING sur les deux tables : la clé de la liste est
// un UUID déterministe ; une relance retrouve la même liste et n'ajoute rien.
async function seedWishlists(db) {
  for (const wishlist of WISHLISTS) {
    const wishlistId = seedUuid(`liste:${wishlist.key}`);
    await db.query(
      `INSERT INTO liste_souhaits (id_liste, date_heure, id_client)
       VALUES ($1, now() - make_interval(hours => $2), $3)
       ON CONFLICT (id_liste) DO NOTHING`,
      [wishlistId, wishlist.hoursAgo, seedUuid(`client:${wishlist.client}`)],
    );
    for (const [index, bookNumber] of wishlist.books.entries()) {
      await db.query(
        'INSERT INTO souhaite (id_liste, isbn, rang) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [wishlistId, isbnFor(bookNumber), index + 1],
      );
    }
  }
}

// Résumé affiché à la fin : nombre de lignes par table.
// Pas de table reservation : le seed ne réserve rien (toutes ses listes de
// souhaits sont en attente, à acter pendant la démonstration).
// Pourquoi : permet de constater d'un coup d'œil qu'une relance n'a rien dupliqué.
export async function countRows(db) {
  const tables = ['categorie', 'auteur', 'livre', 'ecrit', 'exemplaire', 'client', 'compte', 'emprunt', 'concerne', 'suggestions', 'associer', 'liste_souhaits', 'souhaite'];
  const counts = {};
  for (const table of tables) {
    // Nom de table issu de la liste fixe ci-dessus, jamais d'une saisie.
    const { rows: [row] } = await db.query(`SELECT count(*)::int AS total FROM ${table}`);
    counts[table] = row.total;
  }
  return counts;
}

export async function seedDatabase({ connectionString, encryptionKey, accountPassword, reset = false }) {
  const db = new pg.Client({ connectionString });
  await db.connect();
  try {
    await db.query('BEGIN');
    if (reset) await db.query(RESET_SQL);
    const categoryIds = await seedCategories(db);
    await seedAuthors(db);
    await seedBooks(db, categoryIds);
    await seedClientsAndAccounts(db, { encryptionKey, accountPassword });
    await seedLoans(db);
    await retireBooks(db);
    await seedSuggestions(db);
    await seedWishlists(db);
    await db.query('COMMIT');
    return await countRows(db);
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    await db.end();
  }
}
