// Journal des actions du bibliothécaire (audit OWASP du 2026-12-21, contrôle 9.1).
//
// Pour chaque action qui modifie des données, on vérifie qu'une ligne est
// écrite avec QUI (compte du bibliothécaire) et SUR QUOI (identifiants
// techniques), et que le journal ne contient aucune donnée personnelle ni
// texte saisi (nom, e-mail, numéro national, adresse, titre). On vérifie aussi
// qu'une action REFUSÉE n'écrit aucun événement d'action.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, createPool } from '../src/db/pool.js';
import { CLIENTS, isbnFor, LIBRARIAN_EMAIL } from '../src/db/seed/dataset.js';
import { seedDatabase } from '../src/db/seed/seedDatabase.js';
import { createTempDatabase, createTestSeedSecrets, skipWithoutDatabase as skip } from './helpers/tempDatabase.js';
import { createTestApp, TEST_ORIGIN } from './helpers/testApp.js';

const secrets = createTestSeedSecrets();
// Données fictives saisies pendant le test : aucune ne doit finir au journal.
const NEW_CLIENT = {
  nationalNumber: '99.13.20-020.95', lastName: 'Journalisé', firstName: 'Gaston', street: 'Rue Secrète',
  number: '9', postalCode: '1000', city: 'Bruxelles', email: 'gaston.journal@example.test',
};
const NEW_ISBN = '9782070368228';
const NEW_TITLE = 'Titre fictif pour le journal';

describe('Journal des actions du bibliothécaire', { skip }, () => {
  const { app, logLines } = createTestApp({ encryptionKey: secrets.encryptionKey });
  let tempDatabase;
  let cookie;
  let librarianId;

  const cookieOf = (response) => response.headers['set-cookie'][0].split(';')[0];
  const send = (method, url, body) => request(app)[method](url).set('Origin', TEST_ORIGIN).set('Cookie', cookie).send(body);
  // Lignes d'action écrites pendant `action` (le journal est partagé).
  async function eventsDuring(action) {
    const start = logLines.length;
    const response = await action();
    const events = logLines.slice(start).map((line) => JSON.parse(line)).filter((line) => line.event !== 'http_request');
    return { response, events };
  }
  function expectEvent(events, name, target) {
    const found = events.find((line) => line.event === name);
    assert.ok(found, `événement ${name} absent : ${JSON.stringify(events)}`);
    assert.equal(found.accountId, librarianId, 'auteur de l\'action');
    for (const [key, value] of Object.entries(target)) assert.equal(found[key], value, `${name}.${key}`);
    return found;
  }

  before(async () => {
    tempDatabase = await createTempDatabase();
    await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets });
    createPool(tempDatabase.appUrl);
    const login = await request(app).post('/api/auth/login').set('Origin', TEST_ORIGIN)
      .send({ email: LIBRARIAN_EMAIL, password: secrets.accountPassword });
    cookie = cookieOf(login);
    librarianId = login.body.user.id;
  });

  after(async () => {
    await closePool();
    await tempDatabase?.drop();
  });

  it('fiches clients : inscription, modification, réinitialisation du mot de passe', async () => {
    const created = await eventsDuring(() => send('post', '/api/clients', NEW_CLIENT));
    assert.equal(created.response.status, 201);
    const clientId = created.response.body.client.id;
    expectEvent(created.events, 'client_created', { clientId });

    const { nationalNumber, ...withoutNumber } = NEW_CLIENT;
    const updated = await eventsDuring(() => send('put', `/api/clients/${clientId}`, { ...withoutNumber, city: 'Ixelles' }));
    assert.equal(updated.response.status, 200);
    expectEvent(updated.events, 'client_updated', { clientId });

    const reset = await eventsDuring(() => send('post', `/api/clients/${clientId}/password-reset`));
    expectEvent(reset.events, 'password_reset', { clientId });
  });

  it('emprunts : prêt et retour', async () => {
    const clients = (await send('get', '/api/clients?q=bruno')).body.items;
    const brunoId = clients[0].id;
    const today = new Date().toISOString().slice(0, 10);
    const loan = await eventsDuring(() => send('post', '/api/loans', { isbn: isbnFor(20), clientId: brunoId, loanDate: today }));
    assert.equal(loan.response.status, 201, JSON.stringify(loan.response.body));
    const { loanId, copyId } = loan.response.body;
    expectEvent(loan.events, 'loan_created', { loanId, copyId, clientId: brunoId });

    const back = await eventsDuring(() => send('patch', `/api/loans/${loanId}/copies/${copyId}/return`, { returnDate: today }));
    assert.equal(back.response.status, 200);
    expectEvent(back.events, 'loan_returned', { loanId, copyId });
  });

  it('catalogue : livres, exemplaires, auteurs, catégories', async () => {
    const category = await eventsDuring(() => send('post', '/api/categories', { name: 'Catégorie journal' }));
    const categoryId = category.response.body.id;
    expectEvent(category.events, 'category_created', { categoryId });
    expectEvent((await eventsDuring(() => send('put', `/api/categories/${categoryId}`, { name: 'Catégorie renommée' }))).events,
      'category_updated', { categoryId });

    const author = await eventsDuring(() => send('post', '/api/authors', { lastName: 'Auteur-journal', firstName: 'Fictif' }));
    const authorId = author.response.body.id;
    expectEvent(author.events, 'author_created', { authorId });
    expectEvent((await eventsDuring(() => send('put', `/api/authors/${authorId}`, { lastName: 'Auteur-renommé' }))).events,
      'author_updated', { authorId });

    const book = await eventsDuring(() => send('post', '/api/books', {
      isbn: NEW_ISBN, title: NEW_TITLE, categoryId, authorIds: [authorId], copyCount: 1, publisher: 'Éditions fictives',
    }));
    assert.equal(book.response.status, 201, JSON.stringify(book.response.body));
    expectEvent(book.events, 'book_created', { isbn: NEW_ISBN });
    const edited = await eventsDuring(() => send('put', `/api/books/${NEW_ISBN}`, {
      title: NEW_TITLE, categoryId, authorIds: [authorId], retired: false,
    }));
    expectEvent(edited.events, 'book_updated', { isbn: NEW_ISBN, retired: false });

    const copy = await eventsDuring(() => send('post', `/api/books/${NEW_ISBN}/copies`, { copyNumber: 2, publisher: 'Éditions fictives' }));
    const copyId = copy.response.body.id;
    expectEvent(copy.events, 'copy_created', { copyId });
    expectEvent((await eventsDuring(() => send('put', `/api/copies/${copyId}`, { copyNumber: 3, publisher: 'Autres éditions' }))).events,
      'copy_updated', { copyId });
    expectEvent((await eventsDuring(() => send('delete', `/api/copies/${copyId}`))).events, 'copy_deleted', { copyId });

    const firstCopy = (await send('get', `/api/books/${NEW_ISBN}/copies`)).body.items[0].id;
    await send('delete', `/api/copies/${firstCopy}`);
    expectEvent((await eventsDuring(() => send('delete', `/api/books/${NEW_ISBN}`))).events, 'book_deleted', { isbn: NEW_ISBN });
    expectEvent((await eventsDuring(() => send('delete', `/api/authors/${authorId}`))).events, 'author_deleted', { authorId });
  });

  it("n'écrit aucun événement d'action pour une action refusée", async () => {
    const refused = await eventsDuring(() => send('post', '/api/categories', { name: '' }));
    assert.equal(refused.response.status, 400);
    assert.deepEqual(refused.events.map((line) => line.event), []);
    const unknown = await eventsDuring(() => send('delete', '/api/authors/00000000-0000-4000-8000-000000000000'));
    assert.equal(unknown.response.status, 404);
    assert.deepEqual(unknown.events.map((line) => line.event), []);
  });

  it('ne contient aucune donnée personnelle ni aucun texte saisi', () => {
    const journal = logLines.join('\n');
    const forbidden = [
      NEW_CLIENT.lastName, NEW_CLIENT.firstName, NEW_CLIENT.email, NEW_CLIENT.street, '99.13.20', '99132002095',
      CLIENTS.bruno.email, CLIENTS.bruno.nom, NEW_TITLE, 'Auteur-journal', 'Catégorie journal', secrets.accountPassword,
    ];
    for (const value of forbidden) assert.ok(!journal.includes(value), `trouvé dans le journal : ${value}`);
  });
});
