// Tests d'intégration de l'API catalogue sur une base jetable remplie par le seed.
// Pourquoi de bout en bout (HTTP → service → SQL → base réelle) : c'est la
// « visibilité des données générées via l'API » exigée par le jalon 2, et
// l'injection SQL (AB13) ne se vérifie vraiment que contre PostgreSQL.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, createPool } from '../src/db/pool.js';
import { BOOKS, CATEGORIES, isbnFor } from '../src/db/seed/dataset.js';
import { seedDatabase } from '../src/db/seed/seedDatabase.js';
import { createTempDatabase, createTestSeedSecrets, skipWithoutDatabase as skip } from './helpers/tempDatabase.js';
import { createTestApp } from './helpers/testApp.js';

const visibleBooks = BOOKS.filter((book) => !book.retire);

describe('API catalogue (publique)', { skip }, () => {
  const { app } = createTestApp();
  let tempDatabase;

  before(async () => {
    tempDatabase = await createTempDatabase();
    await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...createTestSeedSecrets() });
    // L'API se connecte avec le rôle restreint, comme en production.
    createPool(tempDatabase.appUrl);
  });

  after(async () => {
    await closePool();
    await tempDatabase?.drop();
  });

  it('liste les catégories triées par nom, sans session', async () => {
    const response = await request(app).get('/api/categories');
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.items.map((item) => item.name), [...CATEGORIES].sort((a, b) => a.localeCompare(b)));
    assert.ok(response.body.items.every((item) => Number.isInteger(item.id)));
  });

  it('pagine les livres au format du contrat, sans les livres retirés', async () => {
    const response = await request(app).get('/api/books?page=1&pageSize=5');
    assert.equal(response.status, 200);
    assert.equal(response.body.total, visibleBooks.length);
    assert.equal(response.body.items.length, 5);
    assert.deepEqual(Object.keys(response.body.items[0]).sort(), ['authors', 'available', 'category', 'isbn', 'title']);
    assert.ok(!response.body.items.some((item) => item.isbn === isbnFor(19)), 'livre retiré visible');
  });

  it('parcourt toutes les pages sans doublon ni oubli', async () => {
    const seen = [];
    for (let page = 1; page <= 4; page += 1) {
      const response = await request(app).get(`/api/books?page=${page}&pageSize=5`);
      seen.push(...response.body.items.map((item) => item.isbn));
    }
    assert.equal(seen.length, visibleBooks.length);
    assert.equal(new Set(seen).size, visibleBooks.length);
  });

  it('indique la disponibilité réelle de chaque livre', async () => {
    const response = await request(app).get('/api/books?pageSize=100');
    const byIsbn = new Map(response.body.items.map((item) => [item.isbn, item]));
    assert.equal(byIsbn.get(isbnFor(1)).available, true, 'livre 1 : 2 copies sur 3 disponibles');
    assert.equal(byIsbn.get(isbnFor(4)).available, false, 'livre 4 : toutes les copies sorties');
    assert.equal(byIsbn.get(isbnFor(9)).available, false, 'livre 9 : aucun exemplaire');
    assert.deepEqual(byIsbn.get(isbnFor(2)).authors, ['Margaux Aubin', 'Léonie Martel']);
  });

  it('filtre par catégorie', async () => {
    const categories = (await request(app).get('/api/categories')).body.items;
    const policier = categories.find((item) => item.name === 'Policier');
    const response = await request(app).get(`/api/books?category=${policier.id}`);
    assert.equal(response.body.total, BOOKS.filter((book) => book.categorie === 'Policier' && !book.retire).length);
    assert.ok(response.body.items.every((item) => item.category === 'Policier'));
  });

  it('cherche dans le titre et dans le nom des auteurs, sans tenir compte de la casse', async () => {
    const byTitle = await request(app).get('/api/books').query({ q: 'BRUME' });
    assert.deepEqual(byTitle.body.items.map((item) => item.isbn), [isbnFor(1)]);
    const byAuthor = await request(app).get('/api/books').query({ q: 'Léonie Martel' });
    assert.deepEqual(byAuthor.body.items.map((item) => item.isbn).sort(), [isbnFor(1), isbnFor(2)].sort());
  });

  it('ignore les accents dans les deux sens (migration 002)', async () => {
    const withoutAccent = await request(app).get('/api/books').query({ q: 'leonie' });
    assert.deepEqual(withoutAccent.body.items.map((item) => item.isbn).sort(), [isbnFor(1), isbnFor(2)].sort());
    // « Héliade » est écrit avec accent dans le titre ; « heliade » doit le trouver.
    const inTitle = await request(app).get('/api/books').query({ q: 'heliade' });
    assert.deepEqual(inTitle.body.items.map((item) => item.isbn), [isbnFor(7)]);
    // Et une saisie aux accents erronés (« CÎTÉ ») trouve quand même « Cité ».
    const accentedQuery = await request(app).get('/api/books').query({ q: 'CÎTÉ' });
    assert.deepEqual(accentedQuery.body.items.map((item) => item.isbn), [isbnFor(9)]);
  });

  it('traite les jokers SQL comme du texte (pas de « tout le catalogue »)', async () => {
    for (const q of ['%', '_', '\\']) {
      const response = await request(app).get('/api/books').query({ q });
      assert.equal(response.body.total, 0, `q=${q}`);
    }
  });

  it("résiste à une tentative d'injection SQL (AB13)", async () => {
    const response = await request(app).get('/api/books').query({ q: "' OR 1=1; DROP TABLE livre; --" });
    assert.equal(response.status, 200);
    assert.equal(response.body.total, 0);
    const stillThere = await request(app).get('/api/books');
    assert.equal(stillThere.body.total, visibleBooks.length);
  });

  it('refuse des paramètres invalides avec le format d\'erreur du contrat', async () => {
    const response = await request(app).get('/api/books?pageSize=1000&tri=titre');
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
    assert.ok(response.body.error.fields.pageSize);
    assert.ok(response.body.error.fields.tri);
  });

  it('renvoie une page vide mais le bon total au-delà de la dernière page', async () => {
    const response = await request(app).get('/api/books?page=50');
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.items, []);
    assert.equal(response.body.total, visibleBooks.length);
  });
});
