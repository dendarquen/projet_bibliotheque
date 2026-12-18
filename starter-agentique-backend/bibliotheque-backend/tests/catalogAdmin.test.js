// Tests d'intégration de la gestion du catalogue (jalon 4, F3).
//
// Base jetable remplie par le seed ; l'API utilise le rôle restreint, comme en
// production. Couvre : droits (visiteur 401, client 403, bibliothécaire OK —
// AB2), ISBN invalides et doublons (10/13 chiffres), retrait explicite et
// suppression refusée d'un livre emprunté (décision du 2026-12-15), exemplaires
// et disponibilité, catégories et auteurs, champs inattendus refusés.

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, createPool } from '../src/db/pool.js';
import { CLIENTS, isbnFor, LIBRARIAN_EMAIL, SUMMARIES, WRITING_STYLES } from '../src/db/seed/dataset.js';
import { seedDatabase, seedUuid } from '../src/db/seed/seedDatabase.js';
import { createTempDatabase, createTestSeedSecrets, skipWithoutDatabase as skip } from './helpers/tempDatabase.js';
import { createTestApp, TEST_ORIGIN } from './helpers/testApp.js';

const secrets = createTestSeedSecrets();
// ISBN réels de référence (aucun lien avec le jeu de données) : 0-306-40615-2
// et son équivalent 978-0-306-40615-7.
const NEW_ISBN_13 = '9780306406157';
const NEW_ISBN_10 = '0306406152';

describe('Gestion du catalogue (bibliothécaire)', { skip }, () => {
  const { app, logLines } = createTestApp();
  let tempDatabase;
  let librarianCookie;
  let clientCookie;
  let romanId;
  let authorId;
  // Corps de création valide (exemplaires compris), complété dans before() avec la catégorie.
  let NEW_BOOK;

  // Requête authentifiée : cookie de session + Origin (requêtes modifiantes).
  const as = (cookie) => ({
    get: (url) => request(app).get(url).set('Cookie', cookie ?? ''),
    post: (url, body) => request(app).post(url).set('Origin', TEST_ORIGIN).set('Cookie', cookie ?? '').send(body),
    put: (url, body) => request(app).put(url).set('Origin', TEST_ORIGIN).set('Cookie', cookie ?? '').send(body),
    delete: (url) => request(app).delete(url).set('Origin', TEST_ORIGIN).set('Cookie', cookie ?? ''),
  });
  const librarian = () => as(librarianCookie);

  async function loginCookie(email) {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ email, password: secrets.accountPassword });
    assert.equal(response.status, 200);
    return response.headers['set-cookie'][0].split(';')[0];
  }

  before(async () => {
    tempDatabase = await createTempDatabase();
    await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets });
    createPool(tempDatabase.appUrl);
    librarianCookie = await loginCookie(LIBRARIAN_EMAIL);
    clientCookie = await loginCookie(CLIENTS.alice.email);
    const categories = await request(app).get('/api/categories');
    romanId = categories.body.items.find((item) => item.name === 'Roman').id;
    NEW_BOOK = { isbn: NEW_ISBN_13, title: 'X', categoryId: romanId, authorIds: [], copyCount: 1, publisher: 'Éditions Fictives' };
    const authors = await request(app).get('/api/authors?q=martel');
    authorId = authors.body.items[0].id;
  });

  after(async () => {
    await closePool();
    await tempDatabase?.drop();
  });

  describe('droits (AB2)', () => {
    const attempts = [
      ['post', '/api/books', {}],
      ['put', `/api/books/${isbnFor(1)}`, {}],
      ['delete', `/api/books/${isbnFor(1)}`],
      ['get', `/api/books/${isbnFor(1)}/copies`],
      ['post', `/api/books/${isbnFor(1)}/copies`, {}],
      ['post', '/api/categories', {}],
      ['post', '/api/authors', {}],
      ['delete', '/api/copies/00000000-0000-4000-8000-000000000000'],
      ['get', '/api/books?includeRetired=true'],
      ['get', `/api/books/${isbnFor(19)}?includeRetired=true`],
    ];

    it('refuse un visiteur (401) sur chaque route de gestion', async () => {
      for (const [method, url, body] of attempts) {
        const response = await as(undefined)[method](url, body);
        assert.equal(response.status, 401, `${method} ${url}`);
      }
    });

    it('refuse un client connecté (403) et journalise la tentative', async () => {
      for (const [method, url, body] of attempts) {
        const response = await as(clientCookie)[method](url, body);
        assert.equal(response.status, 403, `${method} ${url}`);
        assert.equal(response.body.error.code, 'FORBIDDEN');
      }
      assert.ok(logLines.some((line) => line.includes('"event":"forbidden"')));
    });
  });

  describe('lecture publique et variante bibliothécaire', () => {
    it('renvoie le détail public au format du contrat', async () => {
      const response = await request(app).get(`/api/books/${isbnFor(2)}`);
      assert.equal(response.status, 200);
      assert.deepEqual(
        Object.keys(response.body).sort(),
        ['authors', 'available', 'availableCopies', 'category', 'isbn', 'summary', 'title', 'totalCopies'],
      );
      assert.equal(response.body.summary, SUMMARIES[2]);
      assert.equal(response.body.category.name, 'Roman');
      assert.deepEqual(response.body.authors.map((a) => a.lastName), ['Aubin', 'Martel']);
      assert.ok(response.body.authors.every((a) => /^[0-9a-f-]{36}$/.test(a.id)));
    });

    it('calcule la disponibilité selon les copies', async () => {
      const noCopy = (await request(app).get(`/api/books/${isbnFor(9)}`)).body;
      assert.deepEqual([noCopy.available, noCopy.availableCopies, noCopy.totalCopies], [false, 0, 0]);
      const allOut = (await request(app).get(`/api/books/${isbnFor(4)}`)).body;
      assert.deepEqual([allOut.available, allOut.availableCopies, allOut.totalCopies], [false, 0, 2]);
      const partly = (await request(app).get(`/api/books/${isbnFor(1)}`)).body;
      assert.ok(partly.available && partly.availableCopies > 0 && partly.availableCopies < partly.totalCopies);
    });

    it('cache un livre retiré au public (404) mais le montre au bibliothécaire', async () => {
      assert.equal((await request(app).get(`/api/books/${isbnFor(19)}`)).status, 404);
      const detail = await librarian().get(`/api/books/${isbnFor(19)}?includeRetired=true`);
      assert.equal(detail.status, 200);
      assert.equal(detail.body.retired, true);
      const list = await librarian().get('/api/books?includeRetired=true&pageSize=100');
      assert.equal(list.body.items.find((item) => item.isbn === isbnFor(19)).retired, true);
      assert.ok(list.body.items.every((item) => typeof item.retired === 'boolean'));
    });

    // Fiche publique d'un auteur (ajoutée le 2026-12-16).
    it("renvoie la fiche d'un auteur au format du contrat, sans session", async () => {
      const response = await request(app).get(`/api/authors/${seedUuid('auteur:lemaire')}`);
      assert.equal(response.status, 200);
      assert.deepEqual(Object.keys(response.body).sort(), ['books', 'firstName', 'id', 'lastName', 'writingStyle']);
      assert.equal(response.body.writingStyle, WRITING_STYLES.lemaire);
      // Triés par titre ; chaque livre au format attendu.
      assert.deepEqual(response.body.books.map((b) => b.title), ['Le Club des cabanes', 'Pipo et la lune rousse']);
      assert.deepEqual(Object.keys(response.body.books[0]).sort(), ['available', 'category', 'isbn', 'title']);
      assert.equal(response.body.books[0].category, 'Jeunesse');
    });

    it("n'inclut pas les livres retirés dans la fiche d'un auteur", async () => {
      const response = await request(app).get(`/api/authors/${seedUuid('auteur:nkemba')}`);
      const isbns = response.body.books.map((b) => b.isbn).sort();
      assert.deepEqual(isbns, [isbnFor(10), isbnFor(12)].sort());
      assert.ok(!isbns.includes(isbnFor(19)), 'livre retiré listé');
    });

    it("refuse un identifiant d'auteur inconnu ou mal formé (404) et tout paramètre (400)", async () => {
      assert.equal((await request(app).get('/api/authors/00000000-0000-4000-8000-000000000000')).status, 404);
      assert.equal((await request(app).get("/api/authors/1'%20OR%20'1'='1")).status, 404);
      const withParam = await request(app).get(`/api/authors/${seedUuid('auteur:lemaire')}?includeRetired=true`);
      assert.equal(withParam.status, 400);
    });

    it('répond 404 à un ISBN mal formé, sans erreur serveur', async () => {
      for (const isbn of ['abc', '9791099999999', "1' OR '1'='1", '0'.repeat(200)]) {
        assert.equal((await request(app).get(`/api/books/${encodeURIComponent(isbn)}`)).status, 404, isbn);
      }
    });

    it("accepte un ISBN avec tirets dans l'URL", async () => {
      const isbn = isbnFor(2);
      const dashed = `${isbn.slice(0, 3)}-${isbn.slice(3, 5)}-${isbn.slice(5)}`;
      assert.equal((await request(app).get(`/api/books/${dashed}`)).body.isbn, isbn);
    });

    it('pagine et recherche les auteurs sans accents', async () => {
      const response = await request(app).get('/api/authors?q=leonie&pageSize=5');
      assert.equal(response.status, 200);
      assert.deepEqual(response.body.items.map((a) => `${a.firstName} ${a.lastName}`), ['Léonie Martel']);
      const page = await request(app).get('/api/authors?page=1&pageSize=5');
      assert.equal(page.body.total, 12);
      assert.equal(page.body.items.length, 5);
      assert.equal((await request(app).get('/api/authors?sort=nom')).status, 400);
    });
  });

  describe('livres', () => {
    it('refuse les entrées invalides avec un message par champ', async () => {
      const cases = [
        [{ isbn: '9780306406158', title: 'X', categoryId: romanId, authorIds: [] }, 'isbn'],
        [{ isbn: NEW_ISBN_13, title: '   ', categoryId: romanId, authorIds: [] }, 'title'],
        [{ isbn: NEW_ISBN_13, title: 'X', categoryId: '1', authorIds: [] }, 'categoryId'],
        [{ isbn: NEW_ISBN_13, title: 'X', categoryId: romanId, authorIds: ['pas-un-uuid'] }, 'authorIds.0'],
        [{ isbn: NEW_ISBN_13, title: 'X', categoryId: romanId, authorIds: [authorId, authorId] }, 'authorIds'],
        [{ isbn: NEW_ISBN_13, title: 'X', categoryId: romanId, authorIds: [], retired: true }, 'retired'],
        [{ isbn: NEW_ISBN_13, title: 'X', categoryId: romanId, authorIds: [], summary: 'x'.repeat(1001) }, 'summary'],
        [{ isbn: NEW_ISBN_13, title: 'X', categoryId: romanId, authorIds: [], summary: 'a\u0000b' }, 'summary'],
        [{ isbn: NEW_ISBN_13, title: 'X', categoryId: romanId, authorIds: [], summary: 'a\u001Bb' }, 'summary'],
        [{ isbn: NEW_ISBN_13, title: 'X', categoryId: romanId, authorIds: [], summary: 42 }, 'summary'],
        // Exemplaires créés avec le livre : de 1 à 50, entier, maison d'édition obligatoire.
        [{ ...NEW_BOOK, copyCount: undefined }, 'copyCount'],
        [{ ...NEW_BOOK, copyCount: 0 }, 'copyCount'],
        [{ ...NEW_BOOK, copyCount: 51 }, 'copyCount'],
        [{ ...NEW_BOOK, copyCount: 1.5 }, 'copyCount'],
        [{ ...NEW_BOOK, copyCount: '2' }, 'copyCount'],
        [{ ...NEW_BOOK, publisher: '   ' }, 'publisher'],
        [{ ...NEW_BOOK, publisher: undefined }, 'publisher'],
        [{ ...NEW_BOOK, publisher: 'x'.repeat(101) }, 'publisher'],
      ];
      for (const [body, field] of cases) {
        const response = await librarian().post('/api/books', body);
        assert.equal(response.status, 400, field);
        assert.ok(response.body.error.fields[field], `${field} : ${JSON.stringify(response.body.error.fields)}`);
      }
    });

    it('refuse une catégorie ou un auteur inexistant (400 sur le bon champ)', async () => {
      const response = await librarian().post('/api/books', {
        ...NEW_BOOK, categoryId: 32000, authorIds: ['00000000-0000-4000-8000-000000000000'],
      });
      assert.equal(response.status, 400);
      assert.deepEqual(Object.keys(response.body.error.fields).sort(), ['authorIds', 'categoryId']);
      // Transaction annulée : ni le livre ni ses exemplaires n'ont été créés.
      assert.equal((await librarian().get(`/api/books/${NEW_ISBN_13}?includeRetired=true`)).status, 404);
    });

    it('crée un livre (ISBN avec tirets normalisé) avec ses exemplaires numérotés 1 à N', async () => {
      const response = await librarian().post('/api/books', {
        ...NEW_BOOK, isbn: '978-0-306-40615-7', title: '  Livre de test fictif ', authorIds: [authorId],
        copyCount: 2, publisher: ' Éditions Fictives ',
      });
      assert.equal(response.status, 201);
      assert.equal(response.headers.location, `/api/books/${NEW_ISBN_13}`);
      assert.equal(response.body.isbn, NEW_ISBN_13);
      assert.equal(response.body.title, 'Livre de test fictif');
      assert.deepEqual(
        [response.body.available, response.body.availableCopies, response.body.totalCopies, response.body.retired],
        [true, 2, 2, false],
      );
      const copies = (await librarian().get(`/api/books/${NEW_ISBN_13}/copies`)).body.items;
      assert.deepEqual(copies.map((copy) => [copy.copyNumber, copy.publisher, copy.available]), [
        [1, 'Éditions Fictives', true],
        [2, 'Éditions Fictives', true],
      ]);
    });

    it('refuse un doublon, y compris sous son écriture ISBN-10 (409)', async () => {
      const body = { ...NEW_BOOK, title: 'Doublon' };
      assert.equal((await librarian().post('/api/books', { ...body, isbn: NEW_ISBN_13 })).status, 409);
      assert.equal((await librarian().post('/api/books', { ...body, isbn: NEW_ISBN_10 })).status, 409);
    });

    it('modifie titre, catégorie et auteurs (PUT complet)', async () => {
      const response = await librarian().put(`/api/books/${NEW_ISBN_13}`, {
        title: 'Titre corrigé', categoryId: romanId, authorIds: [], retired: false,
      });
      assert.equal(response.status, 200);
      assert.equal(response.body.title, 'Titre corrigé');
      assert.deepEqual(response.body.authors, []);
      assert.equal((await librarian().put(`/api/books/${NEW_ISBN_13}`, { title: 'X' })).status, 400);
      assert.equal(
        (await librarian().put(`/api/books/${isbnFor(99)}`, { title: 'X', categoryId: romanId, authorIds: [], retired: false })).status,
        404,
      );
    });

    // Contrat : summary facultatif. Création sans résumé → null ; PUT sans
    // summary → inchangé (compatibilité des anciens clients) ; null ou chaîne
    // vide → effacé ; le texte est enregistré tel quel (pas d'interprétation HTML).
    it('enregistre, conserve et efface le résumé (champ facultatif)', async () => {
      const base = { title: 'Titre corrigé', categoryId: romanId, authorIds: [], retired: false };
      const url = `/api/books/${NEW_ISBN_13}`;
      assert.equal((await request(app).get(url)).body.summary, null);

      const html = '  <b>Gras ?</b>\nDeuxième ligne.  ';
      assert.equal((await librarian().put(url, { ...base, summary: html })).body.summary, '<b>Gras ?</b>\nDeuxième ligne.');
      assert.equal((await librarian().put(url, base)).body.summary, '<b>Gras ?</b>\nDeuxième ligne.');
      assert.equal((await request(app).get(url)).body.summary, '<b>Gras ?</b>\nDeuxième ligne.');
      assert.equal((await librarian().put(url, { ...base, summary: '   ' })).body.summary, null);
      assert.equal((await librarian().put(url, { ...base, summary: 'Court.' })).body.summary, 'Court.');
      assert.equal((await librarian().put(url, { ...base, summary: null })).body.summary, null);
      // Le résumé n'apparaît pas dans la liste (réponses légères).
      const list = await request(app).get('/api/books?pageSize=100');
      assert.ok(list.body.items.every((item) => !('summary' in item)));
    });

    it('retire puis remet en service un livre (PUT retired)', async () => {
      const body = { title: 'Titre corrigé', categoryId: romanId, authorIds: [] };
      assert.equal((await librarian().put(`/api/books/${NEW_ISBN_13}`, { ...body, retired: true })).body.retired, true);
      assert.equal((await request(app).get(`/api/books/${NEW_ISBN_13}`)).status, 404);
      const list = await request(app).get('/api/books?pageSize=100');
      assert.ok(!list.body.items.some((item) => item.isbn === NEW_ISBN_13));

      assert.equal((await librarian().put(`/api/books/${NEW_ISBN_13}`, { ...body, retired: false })).body.retired, false);
      assert.equal((await request(app).get(`/api/books/${NEW_ISBN_13}`)).status, 200);
    });

    it('refuse de supprimer un livre déjà emprunté (409) sans rien modifier', async () => {
      const response = await librarian().delete(`/api/books/${isbnFor(1)}`);
      assert.equal(response.status, 409);
      assert.equal(response.body.error.code, 'CONFLICT');
      // Une réponse d'erreur ne cache aucune action : le livre n'est pas retiré.
      assert.equal((await request(app).get(`/api/books/${isbnFor(1)}`)).status, 200);
    });

    it('refuse de supprimer un livre jamais emprunté mais cité dans une suggestion (409)', async () => {
      // Livre 20 du seed : aucun emprunt, mais proposé à Alice (SUGGESTIONS).
      // Pourquoi : l'historique des recommandations doit rester lisible.
      assert.equal((await librarian().delete(`/api/books/${isbnFor(20)}`)).status, 409);
      assert.equal((await request(app).get(`/api/books/${isbnFor(20)}`)).status, 200);
    });
  });

  describe('exemplaires', () => {
    let copyId;

    it('ajoute des exemplaires et met à jour la disponibilité', async () => {
      const created = await librarian().post(`/api/books/${NEW_ISBN_13}/copies`, { copyNumber: 3, publisher: 'Éditions Fictives' });
      assert.equal(created.status, 201);
      assert.deepEqual(Object.keys(created.body).sort(), ['available', 'copyNumber', 'id', 'publisher', 'reserved']);
      assert.equal(created.body.available, true);
      copyId = created.body.id;
      const detail = (await request(app).get(`/api/books/${NEW_ISBN_13}`)).body;
      assert.deepEqual([detail.available, detail.availableCopies, detail.totalCopies], [true, 3, 3]);
    });

    it('refuse un numéro déjà utilisé pour ce livre (409) et un numéro invalide (400)', async () => {
      assert.equal((await librarian().post(`/api/books/${NEW_ISBN_13}/copies`, { copyNumber: 1, publisher: 'Autre' })).status, 409);
      const invalid = await librarian().post(`/api/books/${NEW_ISBN_13}/copies`, { copyNumber: 0, publisher: '' });
      assert.equal(invalid.status, 400);
      assert.deepEqual(Object.keys(invalid.body.error.fields).sort(), ['copyNumber', 'publisher']);
      assert.equal((await librarian().post(`/api/books/${isbnFor(99)}/copies`, { copyNumber: 1, publisher: 'X' })).status, 404);
    });

    it('liste les exemplaires triés par numéro', async () => {
      const response = await librarian().get(`/api/books/${isbnFor(1)}/copies`);
      assert.equal(response.status, 200);
      assert.deepEqual(response.body.items.map((copy) => copy.copyNumber), [1, 2, 3]);
      assert.ok(response.body.items.some((copy) => !copy.available), 'le livre 1 a une copie sortie');
    });

    it('modifie un exemplaire', async () => {
      const response = await librarian().put(`/api/copies/${copyId}`, { copyNumber: 7, publisher: 'Éditions Corrigées' });
      assert.equal(response.status, 200);
      assert.deepEqual([response.body.copyNumber, response.body.publisher], [7, 'Éditions Corrigées']);
      assert.equal((await librarian().put('/api/copies/pas-un-uuid', { copyNumber: 1, publisher: 'X' })).status, 404);
    });

    it('refuse un exemplaire pour un livre retiré (409)', async () => {
      assert.equal((await librarian().post(`/api/books/${isbnFor(19)}/copies`, { copyNumber: 9, publisher: 'X' })).status, 409);
    });

    it('supprime une copie jamais prêtée (204), refuse une copie déjà prêtée (409)', async () => {
      const loaned = (await librarian().get(`/api/books/${isbnFor(1)}/copies`)).body.items.find((copy) => !copy.available);
      assert.equal((await librarian().delete(`/api/copies/${loaned.id}`)).status, 409);
      assert.equal((await librarian().delete(`/api/copies/${copyId}`)).status, 204);
      assert.equal((await librarian().delete(`/api/copies/${copyId}`)).status, 404);
    });
  });

  describe('suppression physique', () => {
    it('supprime un livre jamais emprunté ni suggéré, avec ses exemplaires (204)', async () => {
      await librarian().post(`/api/books/${NEW_ISBN_13}/copies`, { copyNumber: 4, publisher: 'Éditions Fictives' });
      assert.equal((await librarian().delete(`/api/books/${NEW_ISBN_13}`)).status, 204);
      assert.equal((await librarian().get(`/api/books/${NEW_ISBN_13}?includeRetired=true`)).status, 404);
      assert.equal((await librarian().delete(`/api/books/${NEW_ISBN_13}`)).status, 404);
    });
  });

  describe('catégories', () => {
    let categoryId;

    it('crée une catégorie visible publiquement', async () => {
      const response = await librarian().post('/api/categories', { name: ' Poésie ' });
      assert.equal(response.status, 201);
      assert.equal(response.body.name, 'Poésie');
      categoryId = response.body.id;
      const list = await request(app).get('/api/categories');
      assert.ok(list.body.items.some((item) => item.id === categoryId));
    });

    it('refuse un doublon, même avec une autre casse (409)', async () => {
      assert.equal((await librarian().post('/api/categories', { name: 'poésie' })).status, 409);
      assert.equal((await librarian().put(`/api/categories/${categoryId}`, { name: 'roman' })).status, 409);
    });

    it('renomme une catégorie, y compris un simple changement de casse', async () => {
      assert.equal((await librarian().put(`/api/categories/${categoryId}`, { name: 'POÉSIE' })).body.name, 'POÉSIE');
      assert.equal((await librarian().put('/api/categories/32000', { name: 'Inconnue' })).status, 404);
      assert.equal((await librarian().put('/api/categories/abc', { name: 'Inconnue' })).status, 404);
      assert.equal((await librarian().post('/api/categories', { name: 'x'.repeat(51) })).status, 400);
    });
  });

  describe('auteurs', () => {
    let newAuthorId;

    it('crée un auteur (prénom facultatif) et le modifie', async () => {
      const created = await librarian().post('/api/authors', { lastName: 'Collectif Fictif' });
      assert.equal(created.status, 201);
      assert.deepEqual([created.body.firstName, created.body.lastName], ['', 'Collectif Fictif']);
      newAuthorId = created.body.id;
      const edited = await librarian().put(`/api/authors/${newAuthorId}`, { lastName: 'Lenoir', firstName: 'Agathe' });
      assert.deepEqual([edited.body.firstName, edited.body.lastName], ['Agathe', 'Lenoir']);
      assert.equal((await librarian().post('/api/authors', { lastName: '  ' })).status, 400);
    });

    // writingStyle facultatif : absent en création → null ; absent du PUT →
    // inchangé ; vide ou null → effacé ; HTML stocké tel quel (texte brut).
    it("enregistre, conserve et efface le style d'écriture", async () => {
      const created = await librarian().post('/api/authors', { lastName: 'Styliste', writingStyle: '  <i>Phrases</i> courtes.  ' });
      assert.equal(created.status, 201);
      assert.equal(created.body.writingStyle, '<i>Phrases</i> courtes.');
      const url = `/api/authors/${created.body.id}`;
      assert.equal((await librarian().put(url, { lastName: 'Styliste' })).body.writingStyle, '<i>Phrases</i> courtes.');
      assert.equal((await request(app).get(url)).body.writingStyle, '<i>Phrases</i> courtes.');
      assert.deepEqual((await request(app).get(url)).body.books, []);
      assert.equal((await librarian().put(url, { lastName: 'Styliste', writingStyle: '' })).body.writingStyle, null);
      assert.equal((await librarian().put(url, { lastName: 'Styliste', writingStyle: 'Ample.' })).body.writingStyle, 'Ample.');
      assert.equal((await librarian().put(url, { lastName: 'Styliste', writingStyle: null })).body.writingStyle, null);
      assert.equal((await librarian().delete(url)).status, 204);
    });

    it("refuse un style d'écriture trop long ou contenant un caractère de contrôle", async () => {
      for (const writingStyle of ['x'.repeat(501), 'a\u0000b', 'a\u001Bb', 42]) {
        const response = await librarian().post('/api/authors', { lastName: 'Refusé', writingStyle });
        assert.equal(response.status, 400);
        assert.ok(response.body.error.fields.writingStyle, JSON.stringify(response.body.error));
      }
    });

    it("réserve la modification du style au bibliothécaire (401 visiteur, 403 client)", async () => {
      const url = `/api/authors/${seedUuid('auteur:lemaire')}`;
      assert.equal((await as(undefined).put(url, { lastName: 'Lemaire', writingStyle: 'Piraté.' })).status, 401);
      assert.equal((await as(clientCookie).put(url, { lastName: 'Lemaire', writingStyle: 'Piraté.' })).status, 403);
      assert.equal((await request(app).get(url)).body.writingStyle, WRITING_STYLES.lemaire);
    });

    it('refuse de supprimer un auteur lié à des livres (409), supprime un auteur libre (204)', async () => {
      assert.equal((await librarian().delete(`/api/authors/${authorId}`)).status, 409);
      const books = await request(app).get('/api/books?q=martel');
      assert.ok(books.body.total > 0, "les livres de l'auteur sont intacts");
      assert.equal((await librarian().delete(`/api/authors/${newAuthorId}`)).status, 204);
      assert.equal((await librarian().delete(`/api/authors/${newAuthorId}`)).status, 404);
    });
  });

  it('ne journalise aucune donnée sensible pendant ces opérations', () => {
    const journal = logLines.join('\n');
    assert.ok(!journal.includes(secrets.accountPassword));
    assert.ok(!journal.includes('@example.test'));
  });
});
