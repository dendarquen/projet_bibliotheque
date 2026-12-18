// Tests de la purge des données arrivées à échéance (jalon 7, ADR-006).
//
// Base jetable remplie par le seed, à laquelle on ajoute des données
// ANCIENNES fictives : une suggestion de 13 mois, un emprunt rendu il y a plus
// de 2 ans, un emprunt ancien encore en cours, une liste de souhaits de
// 13 mois. On vérifie que la purge ne supprime que ce qui est échu, et que la
// simulation ne supprime rien.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { purgeExpiredData } from '../src/db/purge.js';
import { CLIENTS, isbnFor } from '../src/db/seed/dataset.js';
import { seedDatabase } from '../src/db/seed/seedDatabase.js';
import { createTempDatabase, createTestSeedSecrets, skipWithoutDatabase as skip } from './helpers/tempDatabase.js';

describe('Purge RGPD (npm run db:purge)', { skip }, () => {
  let tempDatabase;
  let db;
  const old = {};

  const count = async (sql, params = []) => (await db.query(sql, params)).rows[0].n;
  const copyId = async (book, number) =>
    (await db.query('SELECT id_exemplaire FROM exemplaire WHERE isbn = $1 AND numero_exemplaire = $2', [isbnFor(book), number]))
      .rows[0].id_exemplaire;

  before(async () => {
    tempDatabase = await createTempDatabase();
    await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...createTestSeedSecrets() });
    db = new pg.Client({ connectionString: tempDatabase.ownerUrl });
    await db.connect();
    const clientId = (await db.query('SELECT id_client FROM client WHERE adresse_mail = $1', [CLIENTS.chloe.email]))
      .rows[0].id_client;

    // Suggestion de 13 mois, liée à deux livres.
    old.suggestion = (await db.query(
      `INSERT INTO suggestions (date_heure, nombre_demande_suggestion, id_client)
       VALUES (now() - interval '13 months', 1, $1) RETURNING id_suggestion`, [clientId],
    )).rows[0].id_suggestion;
    await db.query('INSERT INTO associer (id_suggestion, isbn) VALUES ($1, $2), ($1, $3)', [old.suggestion, isbnFor(3), isbnFor(5)]);

    // Liste de souhaits de 13 mois, avec deux livres (décision du 2026-12-18).
    old.wishlist = (await db.query(
      `INSERT INTO liste_souhaits (date_heure, id_client) VALUES (now() - interval '13 months', $1) RETURNING id_liste`,
      [clientId],
    )).rows[0].id_liste;
    await db.query('INSERT INTO souhaite (id_liste, isbn, rang) VALUES ($1, $2, 1), ($1, $3, 2)', [old.wishlist, isbnFor(3), isbnFor(5)]);

    // Emprunt rendu il y a plus de 2 ans (deux lignes).
    old.closedLoan = (await db.query(
      `INSERT INTO emprunt (date_emprunt, id_client) VALUES (current_date - 800, $1) RETURNING id_emprunt`, [clientId],
    )).rows[0].id_emprunt;
    await db.query(
      `INSERT INTO concerne (id_emprunt, id_exemplaire, date_retour) VALUES ($1, $2, current_date - 790), ($1, $3, current_date - 780)`,
      [old.closedLoan, await copyId(3, 2), await copyId(14, 2)],
    );

    // Emprunt très ancien mais dont un exemplaire n'est PAS rendu : conservé.
    old.openLoan = (await db.query(
      `INSERT INTO emprunt (date_emprunt, id_client) VALUES (current_date - 900, $1) RETURNING id_emprunt`, [clientId],
    )).rows[0].id_emprunt;
    await db.query(
      `INSERT INTO concerne (id_emprunt, id_exemplaire, date_retour) VALUES ($1, $2, current_date - 890), ($1, $3, NULL)`,
      [old.openLoan, await copyId(13, 3), await copyId(13, 2)],
    );
  });

  after(async () => {
    await db?.end();
    await tempDatabase?.drop();
  });

  it('en simulation, compte sans rien supprimer', async () => {
    const before = await count('SELECT count(*)::int AS n FROM emprunt');
    const result = await purgeExpiredData({ connectionString: tempDatabase.ownerUrl, dryRun: true });
    assert.deepEqual(result, { suggestions: 1, wishlists: 1, loans: 1 });
    assert.equal(await count('SELECT count(*)::int AS n FROM emprunt'), before);
    assert.equal(await count('SELECT count(*)::int AS n FROM suggestions WHERE id_suggestion = $1', [old.suggestion]), 1);
  });

  it('supprime seulement ce qui est échu, avec les lignes liées', async () => {
    const loansBefore = await count('SELECT count(*)::int AS n FROM emprunt');
    const suggestionsBefore = await count('SELECT count(*)::int AS n FROM suggestions');
    const wishlistsBefore = await count('SELECT count(*)::int AS n FROM liste_souhaits');

    assert.deepEqual(await purgeExpiredData({ connectionString: tempDatabase.ownerUrl }), { suggestions: 1, wishlists: 1, loans: 1 });

    assert.equal(await count('SELECT count(*)::int AS n FROM suggestions'), suggestionsBefore - 1);
    assert.equal(await count('SELECT count(*)::int AS n FROM associer WHERE id_suggestion = $1', [old.suggestion]), 0);
    // Seule la liste de 13 mois part ; les listes récentes du seed restent.
    assert.equal(await count('SELECT count(*)::int AS n FROM liste_souhaits'), wishlistsBefore - 1);
    assert.equal(await count('SELECT count(*)::int AS n FROM souhaite WHERE id_liste = $1', [old.wishlist]), 0);
    assert.equal(await count('SELECT count(*)::int AS n FROM emprunt'), loansBefore - 1);
    assert.equal(await count('SELECT count(*)::int AS n FROM concerne WHERE id_emprunt = $1', [old.closedLoan]), 0);
    assert.equal(await count('SELECT count(*)::int AS n FROM emprunt WHERE id_emprunt = $1', [old.openLoan]), 1, 'emprunt en cours conservé');
  });

  it('relancée, ne trouve plus rien (idempotente)', async () => {
    assert.deepEqual(await purgeExpiredData({ connectionString: tempDatabase.ownerUrl }), { suggestions: 0, wishlists: 0, loans: 0 });
  });
});
