// Tests d'intégration du traitement des listes de souhaits et des réservations
// (migration 007, décisions du 2026-12-18).
//
// Base jetable remplie par le seed. Listes en attente au départ, de la plus
// ancienne à la plus récente : Emma (30 h : livres 3, 14, 18, 6), Bruno
// (26 h : 1, 13, 7), Bruno (2 h : 16, 20). Livre n° 15 : un seul exemplaire ;
// n° 5 : un seul exemplaire ; n° 2 : sa seule copie est sortie.
// Couvre : droits (401/403) et Origin, ordre d'arrivée imposé par le serveur
// (409), liste actée une seule fois même en double clic simultané, dernier
// exemplaire réservé → livre « non honoré » pour la liste suivante,
// disponibilité partout (catalogue, exemplaires, nouvelle liste), prêt du
// livre réservé (au bon client seulement), garde-fous de la base, expiration
// après 7 jours, annulation, suppression d'un exemplaire réservé refusée,
// filtres de la liste, réservations en cours sans numéro national, journal ;
// remise au client (réservation → emprunt officiel à la date du jour) :
// droits, une seule fois même en double clic simultané, réservation terminée
// ou livre retiré refusés.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, createPool, getPool } from '../src/db/pool.js';
import { CLIENTS, isbnFor, LIBRARIAN_EMAIL } from '../src/db/seed/dataset.js';
import { seedDatabase, seedUuid } from '../src/db/seed/seedDatabase.js';
import { createTempDatabase, createTestSeedSecrets, skipWithoutDatabase as skip } from './helpers/tempDatabase.js';
import { createTestApp, TEST_ORIGIN } from './helpers/testApp.js';

const secrets = createTestSeedSecrets();
const DAY_MS = 86_400_000;

describe('Traitement des listes de souhaits', { skip }, () => {
  const { app, logLines } = createTestApp({ encryptionKey: secrets.encryptionKey });
  let tempDatabase;
  const cookies = {};
  const ids = {};
  const lists = {
    emma: seedUuid('liste:emma-1'),
    bruno1: seedUuid('liste:bruno-1'),
    bruno2: seedUuid('liste:bruno-2'),
  };

  const cookieOf = (response) => response.headers['set-cookie'][0].split(';')[0];
  const login = (email) =>
    request(app).post('/api/auth/login').set('Origin', TEST_ORIGIN).send({ email, password: secrets.accountPassword });
  const get = (url, cookie) => request(app).get(url).set('Cookie', cookie ?? '');
  const post = (url, cookie, body) => {
    const pending = request(app).post(url).set('Origin', TEST_ORIGIN).set('Cookie', cookie ?? '');
    return body === undefined ? pending : pending.send(body);
  };
  const processList = (id, cookie = cookies.librarian) => post(`/api/wishlists/${id}/process`, cookie);
  const scalar = async (sql, params = []) => Object.values((await getPool().query(sql, params)).rows[0])[0];
  const reservationCount = () => scalar('SELECT count(*)::int FROM reservation');
  const today = () => scalar('SELECT current_date::text');
  const copiesOf = async (n) => (await get(`/api/books/${isbnFor(n)}/copies`, cookies.librarian)).body.items;
  const bookOf = (wishlist, n) => wishlist.books.find((book) => book.isbn === isbnFor(n));

  before(async () => {
    tempDatabase = await createTempDatabase();
    await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets });
    createPool(tempDatabase.appUrl);
    cookies.librarian = cookieOf(await login(LIBRARIAN_EMAIL));
    for (const name of ['alice', 'bruno', 'chloe', 'david', 'emma']) {
      cookies[name] = cookieOf(await login(CLIENTS[name].email));
      ids[name] = (await get('/api/me', cookies[name])).body.id;
    }
    // Deux listes qui demandent le MÊME livre à un seul exemplaire (n° 15) :
    // Alice d'abord, David ensuite (toutes deux en attente derrière le seed).
    const alice = await post('/api/me/wishlists', cookies.alice, { isbns: [isbnFor(15), isbnFor(5)] });
    const david = await post('/api/me/wishlists', cookies.david, { isbns: [isbnFor(15), isbnFor(7)] });
    assert.equal(alice.status, 201);
    assert.equal(david.status, 201);
    lists.alice = alice.body.wishlist.id;
    lists.david = david.body.wishlist.id;
  });

  after(async () => {
    await closePool();
    await tempDatabase?.drop();
  });

  describe('droits', () => {
    it('refuse un visiteur (401) et un client (403) ; exige l\'en-tête Origin', async () => {
      assert.equal((await processList(lists.emma, '')).status, 401);
      assert.equal((await processList(lists.emma, cookies.emma)).status, 403);
      assert.equal((await get('/api/reservations', cookies.alice)).status, 403);
      assert.equal((await post(`/api/reservations/${lists.emma}/cancel`, cookies.alice)).status, 403);
      const noOrigin = await request(app).post(`/api/wishlists/${lists.emma}/process`).set('Cookie', cookies.librarian);
      assert.equal(noOrigin.status, 403);
      assert.equal(await reservationCount(), 0);
    });

    it('refuse tout paramètre ou corps, et répond 404 à un identifiant inconnu ou mal formé', async () => {
      assert.equal((await post(`/api/wishlists/${lists.emma}/process`, cookies.librarian, { clientId: ids.alice })).status, 400);
      assert.equal((await post(`/api/wishlists/${lists.emma}/process?force=1`, cookies.librarian)).status, 400);
      assert.equal((await processList('00000000-0000-4000-8000-000000000000')).status, 404);
      assert.equal((await processList('pas-un-uuid')).status, 404);
      assert.equal(await reservationCount(), 0);
    });
  });

  describe('premier arrivé, premier servi', () => {
    it('refuse d\'acter une liste tant qu\'une plus ancienne attend (409), sans rien réserver', async () => {
      const response = await processList(lists.bruno2);
      assert.equal(response.status, 409);
      assert.match(response.body.error.message, /ordre d'arrivée/);
      assert.equal(await reservationCount(), 0);
    });

    it('indique la tête de la file dans la liste des listes en attente', async () => {
      const { body } = await get('/api/wishlists?status=pending&order=oldest', cookies.librarian);
      assert.equal(body.status, 'pending');
      assert.deepEqual(body.items.map((item) => item.id).slice(0, 3), [lists.emma, lists.bruno1, lists.bruno2]);
      assert.deepEqual(body.items.map((item) => item.isNext), [true, false, false, false, false]);
      assert.ok(body.items.every((item) => item.processedAt === null));
      assert.equal((await get('/api/wishlists?status=done', cookies.librarian)).status, 400);
    });

    it('acte la plus ancienne : un exemplaire réservé 7 jours par livre disponible', async () => {
      const response = await processList(lists.emma);
      assert.equal(response.status, 200);
      const { wishlist } = response.body;
      assert.ok(Math.abs(Date.parse(wishlist.processedAt) - Date.now()) < 60_000);
      assert.equal(wishlist.isNext, false);
      assert.deepEqual(wishlist.books.map((book) => book.isbn), [3, 14, 18, 6].map(isbnFor), 'ordre du client');
      for (const book of wishlist.books) {
        assert.equal(book.outcome, 'reserved');
        assert.equal(book.reservation.status, 'active');
        assert.equal(book.reservation.copyNumber, 1, 'plus petit numéro libre');
        const days = (Date.parse(book.reservation.expiresAt) - Date.now()) / DAY_MS;
        assert.ok(days > 6.99 && days <= 7, `expire dans ${days} jours`);
      }
      // Qui a acté : le compte du bibliothécaire de la session.
      const processor = await scalar(
        `SELECT c.email FROM liste_souhaits l JOIN compte c ON c.id_compte = l.id_compte_traitement WHERE l.id_liste = $1`,
        [lists.emma],
      );
      assert.equal(processor, LIBRARIAN_EMAIL);
    });

    it('n\'acte une liste qu\'une fois, même avec deux demandes simultanées', async () => {
      const statuses = (await Promise.all([processList(lists.bruno1), processList(lists.bruno1)]))
        .map((response) => response.status)
        .sort();
      assert.deepEqual(statuses, [200, 409]);
      assert.equal((await processList(lists.emma)).status, 409, 'déjà actée');
      // Livre n° 1 : copie 1 sortie (Alice) → la copie 2 est réservée.
      const { body } = await get('/api/me/wishlists', cookies.bruno);
      const bruno1 = body.items.find((item) => item.id === lists.bruno1);
      assert.equal(bookOf(bruno1, 1).reservation.copyNumber, 2);
      assert.equal(await reservationCount(), 7);
      assert.equal((await processList(lists.bruno2)).status, 200);
    });
  });

  describe('dernier exemplaire', () => {
    it("réserve le dernier exemplaire pour la première liste, et ne peut plus l'honorer pour la suivante", async () => {
      const alice = (await processList(lists.alice)).body.wishlist;
      assert.equal(bookOf(alice, 15).outcome, 'reserved');
      assert.equal(bookOf(alice, 5).outcome, 'reserved');

      const david = (await processList(lists.david)).body.wishlist;
      assert.equal(bookOf(david, 15).outcome, 'not_honored');
      assert.equal(bookOf(david, 15).reservation, null);
      // Le reste de la liste est quand même traité : livre n° 7, copie 1 déjà
      // réservée pour Bruno → copie 2 pour David.
      assert.equal(bookOf(david, 7).outcome, 'reserved');
      assert.equal(bookOf(david, 7).reservation.copyNumber, 2);

      // Le client voit le résultat dans ses propres listes.
      const mine = (await get('/api/me/wishlists', cookies.david)).body.items[0];
      assert.ok(mine.processedAt);
      assert.equal(bookOf(mine, 15).outcome, 'not_honored');
    });

    it('rend le livre réservé indisponible partout', async () => {
      assert.equal((await get(`/api/books/${isbnFor(15)}`)).body.available, false);
      const [copy] = await copiesOf(15);
      assert.equal(copy.available, false);
      assert.equal(copy.reserved, true);
      const refused = await post('/api/me/wishlists', cookies.chloe, { isbns: [isbnFor(15)] });
      assert.equal(refused.status, 400);
      assert.equal(refused.body.error.fields['isbns.0'], "Ce livre n'est plus disponible.");
    });
  });

  describe('prêt d\'un livre réservé', () => {
    it("ne le prête pas à un autre client, ni d'office ni en choisissant l'exemplaire", async () => {
      const loanDate = await today();
      const [copy] = await copiesOf(15);
      const auto = await post('/api/loans', cookies.librarian, { isbn: isbnFor(15), clientId: ids.david, loanDate });
      assert.equal(auto.status, 409);
      const chosen = await post('/api/loans', cookies.librarian, { isbn: isbnFor(15), clientId: ids.david, loanDate, copyId: copy.id });
      assert.equal(chosen.status, 409);
      assert.match(chosen.body.error.message, /réservé pour un autre client/);
    });

    it('le prête au client qui l\'a réservé, et clôt la réservation', async () => {
      const response = await post('/api/loans', cookies.librarian, { isbn: isbnFor(15), clientId: ids.alice, loanDate: await today() });
      assert.equal(response.status, 201);
      assert.equal(response.body.copyNumber, 1);
      const alice = (await get('/api/me/wishlists', cookies.alice)).body.items[0];
      assert.equal(bookOf(alice, 15).reservation.status, 'borrowed');
      // Copie 2 du livre n° 1 : réservée pour Bruno ; un prêt d'office à Bruno
      // prend bien SA copie réservée, pas la copie 3 pourtant libre.
      const bruno = await post('/api/loans', cookies.librarian, { isbn: isbnFor(1), clientId: ids.bruno, loanDate: await today() });
      assert.equal(bruno.status, 201);
      assert.equal(bruno.body.copyNumber, 2);
    });

    it('refuse en base un prêt ou une réservation incohérents (dernier rempart)', async () => {
      // Exemplaire du livre n° 5 réservé pour Alice : un prêt à David est refusé
      // par le déclencheur, même en écrivant directement en base.
      const copyId = (await copiesOf(5))[0].id;
      const db = await getPool().connect();
      try {
        await db.query('BEGIN');
        const { rows: [loan] } = await db.query('INSERT INTO emprunt (id_client) VALUES ($1) RETURNING id_emprunt', [ids.david]);
        await assert.rejects(
          db.query('INSERT INTO concerne (id_emprunt, id_exemplaire) VALUES ($1, $2)', [loan.id_emprunt, copyId]),
          (error) => error.code === '23514',
        );
      } finally {
        await db.query('ROLLBACK');
        db.release();
      }
      // Réserver la seule copie, sortie, du livre n° 2 : refusé.
      const outCopy = (await copiesOf(2))[0].id;
      const client = await getPool().connect();
      try {
        await client.query('BEGIN');
        await client.query('INSERT INTO souhaite (id_liste, isbn, rang) VALUES ($1, $2, 3)', [lists.bruno2, isbnFor(2)]);
        await assert.rejects(
          client.query('INSERT INTO reservation (id_exemplaire, id_client, id_liste, isbn) VALUES ($1, $2, $3, $4)', [
            outCopy, ids.bruno, lists.bruno2, isbnFor(2),
          ]),
          (error) => error.code === '23514',
        );
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    });
  });

  describe('fin des réservations', () => {
    it('libère l\'exemplaire après 7 jours, et une liste suivante peut alors l\'obtenir', async () => {
      // Réservation du livre n° 5 (Alice) vieillie de 8 jours.
      await getPool().query(
        `UPDATE reservation SET date_reservation = now() - interval '8 days', date_expiration = now() - interval '1 day'
          WHERE id_liste = $1 AND isbn = $2`,
        [lists.alice, isbnFor(5)],
      );
      assert.equal((await get(`/api/books/${isbnFor(5)}`)).body.available, true);
      const alice = (await get('/api/me/wishlists', cookies.alice)).body.items[0];
      assert.equal(bookOf(alice, 5).reservation.status, 'expired');

      const chloe = await post('/api/me/wishlists', cookies.chloe, { isbns: [isbnFor(5)] });
      const processed = (await processList(chloe.body.wishlist.id)).body.wishlist;
      assert.equal(bookOf(processed, 5).outcome, 'reserved');
      assert.equal(
        await scalar('SELECT motif_fin FROM reservation WHERE id_liste = $1 AND isbn = $2', [lists.alice, isbnFor(5)]),
        'expire',
        'ancienne réservation close',
      );
    });

    it('annule une réservation en cours : l\'exemplaire redevient disponible', async () => {
      const david = (await get('/api/me/wishlists', cookies.david)).body.items[0];
      const { id } = bookOf(david, 7).reservation;
      assert.equal((await post(`/api/reservations/${id}/cancel`, cookies.librarian)).status, 204);
      const copy = (await copiesOf(7)).find((item) => item.copyNumber === 2);
      assert.equal(copy.reserved, false);
      assert.equal(copy.available, true);
      assert.equal((await post(`/api/reservations/${id}/cancel`, cookies.librarian)).status, 409, 'plus en cours');
      assert.equal((await post('/api/reservations/00000000-0000-4000-8000-000000000000/cancel', cookies.librarian)).status, 404);
      assert.equal((await post('/api/reservations/abc/cancel', cookies.librarian)).status, 404);
      const after = (await get('/api/me/wishlists', cookies.david)).body.items[0];
      assert.equal(bookOf(after, 7).reservation.status, 'cancelled');
    });

    it("refuse de supprimer un exemplaire qui a été réservé (409)", async () => {
      const copy = (await copiesOf(14))[0];
      const response = await request(app).delete(`/api/copies/${copy.id}`).set('Origin', TEST_ORIGIN).set('Cookie', cookies.librarian);
      assert.equal(response.status, 409);
    });
  });

  describe('réservations en cours (bibliothécaire)', () => {
    it("les liste, l'échéance la plus proche d'abord, sans numéro national", async () => {
      const response = await get('/api/reservations', cookies.librarian);
      assert.equal(response.status, 200);
      const { items, total } = response.body;
      assert.equal(total, items.length);
      const expiries = items.map((item) => Date.parse(item.expiresAt));
      assert.deepEqual(expiries, [...expiries].sort((a, b) => a - b));
      assert.ok(items.every((item) => Object.keys(item.client).sort().join() === 'firstName,id,lastName'));
      assert.ok(!items.some((item) => item.isbn === isbnFor(15)), 'réservation empruntée absente');
      assert.ok(!JSON.stringify(response.body).toLowerCase().includes('national'));
      assert.equal((await get('/api/reservations?clientId=x', cookies.librarian)).status, 400);
    });

    it('liste les listes actées et journalise sans titre ni identité', async () => {
      const { body } = await get('/api/wishlists?status=processed', cookies.librarian);
      assert.ok(body.items.length >= 6);
      assert.ok(body.items.every((item) => item.processedAt && item.isNext === false));
      // Les événements du traitement ne contiennent que des nombres. (Le journal
      // des requêtes, lui, contient normalement le chemin, ISBN compris.)
      const events = logLines.filter((line) => /"(wishlist_processed|reservation_cancelled)"/.test(line));
      assert.ok(events.some((line) => line.includes('"wishlist_processed"')));
      assert.ok(events.some((line) => line.includes('"reservation_cancelled"')));
      for (const line of events) {
        assert.ok(!line.includes(isbnFor(15)) && !line.includes(CLIENTS.alice.email) && !line.includes(ids.alice), line);
      }
    });
  });

  describe('remise au client : la réservation devient un emprunt officiel', () => {
    const borrow = (id, cookie = cookies.librarian, body) => post(`/api/reservations/${id}/borrow`, cookie, body);
    const reservationOf = async (cookie, listId, n) => {
      const { body } = await get('/api/me/wishlists', cookie);
      return bookOf(body.items.find((item) => item.id === listId), n).reservation;
    };

    it('refuse un visiteur, un client, une requête sans Origin, tout paramètre, un identifiant inconnu', async () => {
      const { id } = await reservationOf(cookies.emma, lists.emma, 3);
      assert.equal((await borrow(id, '')).status, 401);
      assert.equal((await borrow(id, cookies.emma)).status, 403);
      assert.equal((await request(app).post(`/api/reservations/${id}/borrow`).set('Cookie', cookies.librarian)).status, 403);
      assert.equal((await borrow(id, cookies.librarian, { clientId: ids.alice })).status, 400);
      assert.equal((await borrow(id, cookies.librarian, { loanDate: '2026-01-01' })).status, 400);
      assert.equal((await borrow('00000000-0000-4000-8000-000000000000')).status, 404);
      assert.equal((await borrow('abc')).status, 404);
      assert.equal((await reservationOf(cookies.emma, lists.emma, 3)).status, 'active', 'rien n\'a changé');
    });

    it("crée l'emprunt du client titulaire, à la date du jour, et clôt la réservation", async () => {
      const { id } = await reservationOf(cookies.emma, lists.emma, 3);
      const response = await borrow(id);
      assert.equal(response.status, 201);
      const line = response.body;
      assert.equal(line.client.id, ids.emma);
      assert.equal(line.isbn, isbnFor(3));
      assert.equal(line.copyNumber, 1);
      assert.equal(line.loanDate, await today());
      assert.equal(line.returnDate, null);
      assert.match(line.number, /^EMP-\d{8}$/);
      assert.equal((await reservationOf(cookies.emma, lists.emma, 3)).status, 'borrowed');
      const myLoans = (await get('/api/me/loans?status=open', cookies.emma)).body.items;
      assert.ok(myLoans.some((loan) => loan.isbn === isbnFor(3) && loan.copyNumber === 1));
      const copy = (await copiesOf(3)).find((item) => item.copyNumber === 1);
      assert.deepEqual([copy.available, copy.reserved], [false, false]);
      assert.equal((await borrow(id)).status, 409, 'déjà empruntée');
    });

    it("n'enregistre qu'un emprunt malgré deux demandes simultanées", async () => {
      const { id } = await reservationOf(cookies.emma, lists.emma, 14);
      const statuses = (await Promise.all([borrow(id), borrow(id)])).map((response) => response.status).sort();
      assert.deepEqual(statuses, [201, 409]);
      const copyId = (await copiesOf(14)).find((item) => item.copyNumber === 1).id;
      assert.equal(await scalar('SELECT count(*)::int FROM concerne WHERE id_exemplaire = $1', [copyId]), 1);
    });

    it('refuse une réservation expirée ou annulée', async () => {
      const expired = await reservationOf(cookies.bruno, lists.bruno1, 13);
      await getPool().query(
        `UPDATE reservation SET date_reservation = now() - interval '8 days', date_expiration = now() - interval '1 day'
          WHERE id_reservation = $1`,
        [expired.id],
      );
      assert.equal((await borrow(expired.id)).status, 409);
      const cancelled = await reservationOf(cookies.david, lists.david, 7);
      assert.equal(cancelled.status, 'cancelled');
      assert.equal((await borrow(cancelled.id)).status, 409);
    });

    it('refuse si le livre a été retiré depuis la réservation, sans rien enregistrer', async () => {
      const { id } = await reservationOf(cookies.emma, lists.emma, 18);
      await getPool().query('UPDATE livre SET retire = true WHERE isbn = $1', [isbnFor(18)]);
      try {
        const response = await borrow(id);
        assert.equal(response.status, 409);
        assert.match(response.body.error.message, /retiré/);
        assert.equal((await reservationOf(cookies.emma, lists.emma, 18)).status, 'active');
      } finally {
        await getPool().query('UPDATE livre SET retire = false WHERE isbn = $1', [isbnFor(18)]);
      }
    });

    it('journalise la remise sans livre ni client', () => {
      const events = logLines.filter((line) => line.includes('"reservation_borrowed"'));
      assert.ok(events.length >= 2);
      for (const line of events) assert.ok(!line.includes(isbnFor(3)) && !line.includes(ids.emma), line);
    });
  });
});
