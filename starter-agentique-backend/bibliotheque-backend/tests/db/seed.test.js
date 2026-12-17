// Tests d'intégration du générateur de données fictives (validation du jalon 2).
//
// Vérifie sur une base jetable : relance sans doublon, remise à zéro propre,
// présence de chaque scénario exigé par le planning, comptes de test
// utilisables, numéros nationaux chiffrés et lisibilité par le rôle de l'API.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { AUTHORS, BOOKS, CLIENTS, LIBRARIAN_EMAIL, SUMMARIES, WRITING_STYLES, isbnFor } from '../../src/db/seed/dataset.js';
import { countRows, seedDatabase, seedUuid } from '../../src/db/seed/seedDatabase.js';
import { createFieldCrypto } from '../../src/security/fieldCrypto.js';
import { verifyPassword } from '../../src/security/password.js';
import { createTempDatabase, createTestSeedSecrets, skipWithoutDatabase as skip } from '../helpers/tempDatabase.js';

describe('Générateur de données fictives', { skip }, () => {
  const secrets = createTestSeedSecrets();
  let tempDatabase;
  let appDb;
  let firstCounts;

  before(async () => {
    tempDatabase = await createTempDatabase();
    firstCounts = await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets });
    // Lectures faites avec le rôle de l'API : prouve que les données générées
    // lui sont bien accessibles.
    appDb = new pg.Client({ connectionString: tempDatabase.appUrl });
    await appDb.connect();
  });

  after(async () => {
    await appDb?.end();
    await tempDatabase?.drop();
  });

  async function scalar(sql, params) {
    const { rows: [row] } = await appDb.query(sql, params);
    return Object.values(row)[0];
  }

  it('remplit chaque table', () => {
    for (const [table, total] of Object.entries(firstCounts)) {
      assert.ok(total > 0, `table ${table} vide`);
    }
  });

  it('peut être relancé sans créer de doublon', async () => {
    const secondCounts = await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets });
    assert.deepEqual(secondCounts, firstCounts);
  });

  it('produit une base propre et identique avec --reset', async () => {
    const resetCounts = await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets, reset: true });
    assert.deepEqual(resetCounts, firstCounts);
  });

  // Compte les phrases : un signe final (. ! ?) suivi d'un espace ou de la fin.
  const sentenceCount = (text) => text.match(/[.!?](\s|$)/g)?.length ?? 0;

  it('donne à chaque livre un résumé de cinq phrases', async () => {
    const { rows } = await appDb.query('SELECT isbn, resume FROM livre');
    assert.equal(rows.length, BOOKS.length);
    for (const book of BOOKS) {
      const row = rows.find((r) => r.isbn === isbnFor(book.n));
      assert.equal(row.resume, SUMMARIES[book.n], `livre ${book.n}`);
      assert.equal(sentenceCount(row.resume), 5, `livre ${book.n} : ${row.resume}`);
    }
  });

  it("donne à chaque auteur un style d'écriture de trois phrases", async () => {
    for (const key of Object.keys(AUTHORS)) {
      const style = await scalar('SELECT style_ecriture FROM auteur WHERE id_auteur = $1', [seedUuid(`auteur:${key}`)]);
      assert.equal(style, WRITING_STYLES[key], key);
      assert.equal(sentenceCount(style), 3, `${key} : ${style}`);
    }
  });

  it('complète un style manquant sans écraser un style modifié', async () => {
    const owner = new pg.Client({ connectionString: tempDatabase.ownerUrl });
    await owner.connect();
    const [martel, dubrac] = [seedUuid('auteur:martel'), seedUuid('auteur:dubrac')];
    const styleOf = (id) => scalar('SELECT style_ecriture FROM auteur WHERE id_auteur = $1', [id]);
    try {
      await owner.query('UPDATE auteur SET style_ecriture = NULL WHERE id_auteur = $1', [martel]);
      await owner.query("UPDATE auteur SET style_ecriture = 'Style modifié.' WHERE id_auteur = $1", [dubrac]);
      await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets });
      assert.equal(await styleOf(martel), WRITING_STYLES.martel);
      assert.equal(await styleOf(dubrac), 'Style modifié.');
      // Remise en état pour les tests suivants.
      await owner.query('UPDATE auteur SET style_ecriture = $2 WHERE id_auteur = $1', [dubrac, WRITING_STYLES.dubrac]);
    } finally {
      await owner.end();
    }
  });

  it('complète un résumé manquant sans écraser un résumé modifié', async () => {
    const owner = new pg.Client({ connectionString: tempDatabase.ownerUrl });
    await owner.connect();
    try {
      await owner.query('UPDATE livre SET resume = NULL WHERE isbn = $1', [isbnFor(1)]);
      await owner.query("UPDATE livre SET resume = 'Résumé modifié.' WHERE isbn = $1", [isbnFor(2)]);
      await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets });
      assert.equal(await scalar('SELECT resume FROM livre WHERE isbn = $1', [isbnFor(1)]), SUMMARIES[1]);
      assert.equal(await scalar('SELECT resume FROM livre WHERE isbn = $1', [isbnFor(2)]), 'Résumé modifié.');
      // Remise en état pour les tests suivants.
      await owner.query('UPDATE livre SET resume = $2 WHERE isbn = $1', [isbnFor(2), SUMMARIES[2]]);
    } finally {
      await owner.end();
    }
  });

  it('contient des exemplaires disponibles et des exemplaires empruntés', async () => {
    assert.ok(Number(await scalar('SELECT count(*) FROM exemplaire_disponibilite WHERE disponible')) > 0);
    assert.ok(Number(await scalar('SELECT count(*) FROM exemplaire_disponibilite WHERE NOT disponible')) > 0);
  });

  it('couvre les cas de disponibilité par livre', async () => {
    const availability = async (n) =>
      (await appDb.query('SELECT * FROM livre_disponibilite WHERE isbn = $1', [isbnFor(n)])).rows[0];
    const partlyLoaned = await availability(1);
    assert.equal(Number(partlyLoaned.exemplaires_disponibles), 2, 'livre 1 : 1 copie sortie sur 3');
    assert.equal(Number((await availability(4)).exemplaires_disponibles), 0, 'livre 4 : toutes les copies sorties');
    assert.equal(Number((await availability(9)).exemplaires_total), 0, 'livre 9 : aucun exemplaire');
    assert.equal(await scalar('SELECT retire FROM livre WHERE isbn = $1', [isbnFor(19)]), true, 'livre 19 retiré');
  });

  it('contient un historique de prêts clôturés et un client sans historique', async () => {
    assert.ok(Number(await scalar('SELECT count(*) FROM concerne WHERE date_retour IS NOT NULL')) > 0);
    const chloe = seedUuid('client:chloe');
    assert.equal(Number(await scalar('SELECT count(*) FROM emprunt WHERE id_client = $1', [chloe])), 0);
    assert.equal(Number(await scalar('SELECT count(*) FROM suggestions WHERE id_client = $1', [chloe])), 0);
  });

  it('contient un quota totalement consommé et un quota partiellement consommé', async () => {
    const quotaUsed = (clientKey) =>
      scalar(
        "SELECT count(*)::int FROM suggestions WHERE id_client = $1 AND date_heure > now() - interval '24 hours'",
        [seedUuid(`client:${clientKey}`)],
      );
    assert.equal(await quotaUsed('alice'), 3);
    assert.equal(await quotaUsed('bruno'), 1);
  });

  it('contient un client dont la dernière demande date du 13 décembre 2026 au plus tard', async () => {
    const felix = seedUuid('client:felix');
    const last = await scalar('SELECT max(date_heure) FROM suggestions WHERE id_client = $1', [felix]);
    assert.equal(last.toISOString(), '2026-12-13T09:30:00.000Z'); // 10 h 30 à Bruxelles
    assert.equal(Number(await scalar('SELECT count(*) FROM suggestions WHERE id_client = $1', [felix])), 2);
  });

  it('lie des suggestions à plusieurs livres', async () => {
    const maxBooks = await scalar('SELECT max(n)::int FROM (SELECT count(*) AS n FROM associer GROUP BY id_suggestion) t');
    assert.ok(maxBooks >= 2);
  });

  it('crée des comptes de test utilisables, un par client et un bibliothécaire', async () => {
    const { rows } = await appDb.query('SELECT email, role, mot_de_passe_hash, id_client FROM compte');
    assert.equal(rows.length, Object.keys(CLIENTS).length + 1);
    const librarian = rows.find((row) => row.email === LIBRARIAN_EMAIL);
    assert.equal(librarian.role, 'bibliothecaire');
    assert.equal(await verifyPassword(librarian.mot_de_passe_hash, secrets.accountPassword), true);
    // Chaque compte client pointe vers une fiche existante (clé étrangère).
    for (const row of rows.filter((account) => account.role === 'client')) {
      assert.equal(Number(await scalar('SELECT count(*) FROM client WHERE id_client = $1', [row.id_client])), 1);
    }
  });

  it('stocke le numéro national chiffré, déchiffrable avec la clé, avec une empreinte cohérente', async () => {
    const crypto = createFieldCrypto(secrets.encryptionKey);
    const { rows: [alice] } = await appDb.query(
      'SELECT numero_national_chiffre, numero_national_empreinte FROM client WHERE id_client = $1',
      [seedUuid('client:alice')],
    );
    assert.ok(!alice.numero_national_chiffre.toString('latin1').includes('99.13'));
    assert.equal(crypto.decrypt(alice.numero_national_chiffre), CLIENTS.alice.numeroNational);
    assert.equal(alice.numero_national_empreinte, crypto.fingerprint(CLIENTS.alice.numeroNational));
  });

  it("n'utilise que le domaine réservé example.test", async () => {
    const { rows } = await appDb.query(
      "SELECT email FROM compte WHERE email NOT LIKE '%@example.test' UNION ALL SELECT adresse_mail FROM client WHERE adresse_mail NOT LIKE '%@example.test'",
    );
    assert.equal(rows.length, 0);
  });

  it('renvoie des comptages cohérents avec la base', async () => {
    const owner = new pg.Client({ connectionString: tempDatabase.ownerUrl });
    await owner.connect();
    try {
      assert.deepEqual(await countRows(owner), firstCounts);
    } finally {
      await owner.end();
    }
  });
});
