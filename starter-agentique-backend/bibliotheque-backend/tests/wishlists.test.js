// Tests d'intégration des listes de souhaits (demande du 2026-12-18).
//
// Base jetable remplie par le seed (listes fictives : Emma il y a 30 h, Bruno
// il y a 26 h et 2 h ; Alice, Chloé et David n'en ont aucune).
// Livres du seed utiles ici : n° 1, 3, 7 disponibles ; n° 2 et 4 tous
// exemplaires sortis ; n° 9 sans exemplaire ; n° 19 retiré.
// Couvre : droits (401/403), en-tête Origin (CSRF), identité tirée de la
// session (AB1/AB4), validation stricte, disponibilité vérifiée PAR LE SERVEUR,
// ordre des livres, date posée par la base, isolement entre clients, tri de
// toutes les listes pour le bibliothécaire sans numéro national, limite de 5
// listes sur 24 h y compris en demandes simultanées, livre souhaité non
// supprimable, journal sans titre ni ISBN.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, createPool, getPool } from '../src/db/pool.js';
import { CLIENTS, isbnFor, LIBRARIAN_EMAIL } from '../src/db/seed/dataset.js';
import { seedDatabase } from '../src/db/seed/seedDatabase.js';
import { createTempDatabase, createTestSeedSecrets, skipWithoutDatabase as skip } from './helpers/tempDatabase.js';
import { createTestApp, TEST_ORIGIN } from './helpers/testApp.js';

const secrets = createTestSeedSecrets();

describe('Listes de souhaits', { skip }, () => {
  const { app, logLines } = createTestApp({ encryptionKey: secrets.encryptionKey });
  let tempDatabase;
  const cookies = {};
  const ids = {};

  const cookieOf = (response) => response.headers['set-cookie'][0].split(';')[0];
  const login = (email) =>
    request(app).post('/api/auth/login').set('Origin', TEST_ORIGIN).send({ email, password: secrets.accountPassword });
  const get = (url, cookie) => request(app).get(url).set('Cookie', cookie ?? '');
  const post = (url, cookie, body) => {
    const pending = request(app).post(url).set('Origin', TEST_ORIGIN).set('Cookie', cookie ?? '');
    return body === undefined ? pending : pending.send(body);
  };
  const countLists = async (clientId) =>
    (await getPool().query('SELECT count(*)::int AS n FROM liste_souhaits WHERE id_client = $1', [clientId])).rows[0].n;

  before(async () => {
    tempDatabase = await createTempDatabase();
    await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets });
    createPool(tempDatabase.appUrl);
    cookies.librarian = cookieOf(await login(LIBRARIAN_EMAIL));
    for (const name of ['alice', 'bruno', 'chloe', 'david', 'emma']) {
      cookies[name] = cookieOf(await login(CLIENTS[name].email));
      ids[name] = (await get('/api/me', cookies[name])).body.id;
    }
  });

  after(async () => {
    await closePool();
    await tempDatabase?.drop();
  });

  describe('droits', () => {
    it('refuse un visiteur (401) et le mauvais rôle (403) sur chaque route', async () => {
      const body = { isbns: [isbnFor(1)] };
      assert.equal((await post('/api/me/wishlists', undefined, body)).status, 401);
      assert.equal((await get('/api/me/wishlists')).status, 401);
      assert.equal((await get('/api/wishlists')).status, 401);
      // Le bibliothécaire n'a pas de liste personnelle ; un client ne voit pas
      // les listes des autres.
      assert.equal((await post('/api/me/wishlists', cookies.librarian, body)).status, 403);
      assert.equal((await get('/api/me/wishlists', cookies.librarian)).status, 403);
      assert.equal((await get('/api/wishlists', cookies.alice)).status, 403);
    });

    it("refuse une validation sans en-tête Origin du frontend (CSRF)", async () => {
      const response = await request(app).post('/api/me/wishlists').set('Cookie', cookies.alice).send({ isbns: [isbnFor(1)] });
      assert.equal(response.status, 403);
      assert.equal(await countLists(ids.alice), 0);
    });

    it("refuse tout identifiant de client : l'identité vient de la session (AB4)", async () => {
      const inBody = await post('/api/me/wishlists', cookies.alice, { isbns: [isbnFor(1)], clientId: ids.bruno });
      assert.equal(inBody.status, 400);
      assert.equal(inBody.body.error.fields.clientId, 'Paramètre inconnu.');
      assert.equal((await post(`/api/me/wishlists?clientId=${ids.bruno}`, cookies.alice, { isbns: [isbnFor(1)] })).status, 400);
      assert.equal((await get(`/api/me/wishlists?clientId=${ids.bruno}`, cookies.alice)).status, 400);
      assert.equal(await countLists(ids.alice), 0);
      assert.equal(await countLists(ids.bruno), 2, 'rien ajouté au nom de Bruno');
    });
  });

  describe('validation', () => {
    it('refuse une liste vide, trop longue, avec doublon, un ISBN mal formé ou un corps absent', async () => {
      const cases = [
        [{ isbns: [] }, 'isbns'],
        [{ isbns: Array.from({ length: 11 }, (_, index) => isbnFor(index + 1)) }, 'isbns'],
        // Même livre écrit avec et sans tirets : doublon après normalisation.
        [{ isbns: [isbnFor(1), `${isbnFor(1).slice(0, 3)}-${isbnFor(1).slice(3)}`] }, 'isbns'],
        [{ isbns: ['9791099999012'] }, 'isbns.0'],
        [{ isbns: ["1' OR '1'='1"] }, 'isbns.0'],
        [{ isbns: isbnFor(1) }, 'isbns'],
        [undefined, 'isbns'],
      ];
      for (const [body, field] of cases) {
        const response = await post('/api/me/wishlists', cookies.alice, body);
        assert.equal(response.status, 400, JSON.stringify(body));
        assert.equal(response.body.error.code, 'VALIDATION_ERROR');
        assert.ok(response.body.error.fields[field], `champ ${field} pour ${JSON.stringify(body)}`);
      }
      assert.equal(await countLists(ids.alice), 0);
    });

    it("refuse les livres indisponibles, retirés ou inconnus, sans rien enregistrer", async () => {
      const response = await post('/api/me/wishlists', cookies.alice, {
        isbns: [isbnFor(1), isbnFor(2), isbnFor(4), isbnFor(9), isbnFor(19), isbnFor(99)],
      });
      assert.equal(response.status, 400);
      const { fields } = response.body.error;
      assert.equal(fields['isbns.0'], undefined, 'le livre n° 1 est disponible');
      for (const index of [1, 2, 3, 4, 5]) assert.equal(fields[`isbns.${index}`], "Ce livre n'est plus disponible.");
      // Tout ou rien : le livre disponible n'a pas été enregistré seul.
      assert.equal(await countLists(ids.alice), 0);
    });
  });

  describe('enregistrement et consultation par le client', () => {
    let created;

    before(async () => {
      // Le deuxième ISBN est saisi avec des tirets : il est normalisé.
      const withDashes = `${isbnFor(1).slice(0, 3)}-${isbnFor(1).slice(3, 5)}-${isbnFor(1).slice(5)}`;
      const response = await post('/api/me/wishlists', cookies.david, { isbns: [isbnFor(7), withDashes, isbnFor(3)] });
      assert.equal(response.status, 201);
      created = response.body.wishlist;
    });

    it("renvoie la liste créée, dans l'ordre du client, datée par le serveur", async () => {
      assert.match(created.id, /^[0-9a-f-]{36}$/);
      assert.deepEqual(created.books.map((book) => book.isbn), [isbnFor(7), isbnFor(1), isbnFor(3)]);
      assert.ok(Math.abs(Date.parse(created.createdAt) - Date.now()) < 60_000, 'date et heure de maintenant');
      const [first] = created.books;
      assert.deepEqual(Object.keys(first).sort(), ['authors', 'available', 'category', 'isbn', 'outcome', 'reservation', 'title']);
      // Liste en attente : pas encore actée, aucun résultat.
      assert.equal(created.processedAt, null);
      assert.equal(first.outcome, null);
      assert.equal(first.available, true);
      const { rows } = await getPool().query('SELECT isbn, rang FROM souhaite WHERE id_liste = $1 ORDER BY rang', [created.id]);
      assert.deepEqual(rows.map((row) => [row.isbn, row.rang]), [[isbnFor(7), 1], [isbnFor(1), 2], [isbnFor(3), 3]]);
    });

    it('liste ses propres listes, de la plus récente à la plus ancienne', async () => {
      const response = await get('/api/me/wishlists', cookies.bruno);
      assert.equal(response.status, 200);
      assert.equal(response.body.total, 2);
      const [newest, oldest] = response.body.items;
      assert.ok(Date.parse(newest.createdAt) > Date.parse(oldest.createdAt));
      assert.deepEqual(newest.books.map((book) => book.isbn), [isbnFor(16), isbnFor(20)]);

      const mine = await get('/api/me/wishlists', cookies.david);
      assert.deepEqual(mine.body.items.map((item) => item.id), [created.id]);
    });

    it("ne montre jamais les listes d'un autre client (AB1)", async () => {
      const response = await get('/api/me/wishlists', cookies.alice);
      assert.equal(response.status, 200);
      assert.deepEqual(response.body.items, []);
      assert.equal(response.body.total, 0);
    });

    it("indique la disponibilité ACTUELLE d'un livre souhaité", async () => {
      await getPool().query('UPDATE livre SET retire = true WHERE isbn = $1', [isbnFor(3)]);
      try {
        const { body } = await get('/api/me/wishlists', cookies.david);
        const book = body.items[0].books.find((item) => item.isbn === isbnFor(3));
        assert.equal(book.available, false);
      } finally {
        await getPool().query('UPDATE livre SET retire = false WHERE isbn = $1', [isbnFor(3)]);
      }
    });

    it("n'écrit ni titre ni ISBN dans le journal", () => {
      const journal = logLines.join('\n');
      assert.ok(journal.includes('"wishlist_created"'));
      assert.ok(!journal.includes(isbnFor(7)));
      assert.ok(!journal.includes("Les Orbites d'Héliade"));
    });
  });

  describe('toutes les listes (bibliothécaire)', () => {
    it('les ordonne par date et heure, sans numéro national', async () => {
      const newest = await get('/api/wishlists', cookies.librarian);
      assert.equal(newest.status, 200);
      assert.equal(newest.body.order, 'newest');
      const dates = newest.body.items.map((item) => Date.parse(item.createdAt));
      assert.deepEqual(dates, [...dates].sort((a, b) => b - a));
      assert.ok(newest.body.total >= 3);
      const emma = newest.body.items.find((item) => item.client.id === ids.emma);
      assert.deepEqual(Object.keys(emma.client).sort(), ['firstName', 'id', 'lastName']);
      assert.equal(emma.client.lastName, CLIENTS.emma.nom);
      assert.ok(!JSON.stringify(newest.body).toLowerCase().includes('national'));

      const oldest = await get('/api/wishlists?order=oldest&pageSize=1', cookies.librarian);
      assert.equal(oldest.body.items.length, 1);
      assert.equal(oldest.body.items[0].client.id, ids.emma, 'la liste la plus ancienne est celle d\'Emma (30 h)');
    });

    it('refuse un ordre ou un paramètre inconnu', async () => {
      assert.equal((await get('/api/wishlists?order=random', cookies.librarian)).status, 400);
      assert.equal((await get('/api/wishlists?order=date_heure;DROP', cookies.librarian)).status, 400);
      assert.equal((await get('/api/wishlists?clientId=x', cookies.librarian)).status, 400);
    });
  });

  describe('limite de 5 listes sur 24 heures', () => {
    it('refuse la 6e liste, même envoyée en même temps que d\'autres', async () => {
      const body = { isbns: [isbnFor(1)] };
      for (let index = 0; index < 3; index += 1) {
        assert.equal((await post('/api/me/wishlists', cookies.chloe, body)).status, 201);
      }
      // Trois validations simultanées alors qu'il n'en reste que deux : le
      // verrou sur la fiche du client les fait passer l'une après l'autre.
      const statuses = (await Promise.all([1, 2, 3].map(() => post('/api/me/wishlists', cookies.chloe, body))))
        .map((response) => response.status)
        .sort();
      assert.deepEqual(statuses, [201, 201, 429]);
      assert.equal(await countLists(ids.chloe), 5);

      const refused = await post('/api/me/wishlists', cookies.chloe, body);
      assert.equal(refused.status, 429);
      assert.equal(refused.body.error.code, 'QUOTA_EXCEEDED');
      const inHours = (Date.parse(refused.body.error.nextAvailableAt) - Date.now()) / 3_600_000;
      assert.ok(inHours > 23.9 && inHours <= 24, `nextAvailableAt dans ${inHours} h`);
    });
  });

  describe('catalogue', () => {
    it("empêche de supprimer un livre souhaité : il doit être retiré (409)", async () => {
      // Livre fictif ajouté pour ce test : jamais emprunté ni suggéré, donc
      // seule sa présence dans une liste de souhaits bloque la suppression.
      const isbn = isbnFor(50);
      await getPool().query(
        `INSERT INTO livre (isbn, titre, id_categorie) SELECT $1, 'Livre fictif souhaité', min(id_categorie) FROM categorie`,
        [isbn],
      );
      await getPool().query("INSERT INTO exemplaire (numero_exemplaire, maison_edition, isbn) VALUES (1, 'Éditions fictives', $1)", [isbn]);
      assert.equal((await post('/api/me/wishlists', cookies.emma, { isbns: [isbn] })).status, 201);

      const response = await request(app).delete(`/api/books/${isbn}`).set('Origin', TEST_ORIGIN).set('Cookie', cookies.librarian);
      assert.equal(response.status, 409);
      const { rowCount } = await getPool().query('SELECT 1 FROM livre WHERE isbn = $1', [isbn]);
      assert.equal(rowCount, 1);
    });
  });
});
