// Tests d'intégration des recommandations (jalon 6, F6) avec une IA SIMULÉE.
//
// Base jetable remplie par le seed (scénarios : Alice 3/3 demandes en 24 h,
// Bruno 1/3, Chloé sans emprunt, David avec emprunts et sans demande).
// Couvre : droits (401/403), quota glissant et 429 avec nextAvailableAt,
// demandes simultanées (AB3), identité tirée de la session (AB1/AB4),
// ISBN inventés ou hors candidats écartés (AB7), aucune donnée personnelle
// transmise à l'IA (ADR-005), échec de l'IA décompté (décision du 2026-12-16),
// service désactivé non décompté, limite globale (AB8), journal sans prompt.
// Aucun appel réel à OpenAI : le recommandeur est remplacé.

import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, createPool, getPool } from '../src/db/pool.js';
import { CLIENTS, isbnFor, LIBRARIAN_EMAIL } from '../src/db/seed/dataset.js';
import { seedDatabase } from '../src/db/seed/seedDatabase.js';
import { AiUnavailableError, createDisabledRecommender } from '../src/integrations/openaiClient.js';
import { createTempDatabase, createTestSeedSecrets, skipWithoutDatabase as skip } from './helpers/tempDatabase.js';
import { createTestApp, TEST_ORIGIN } from './helpers/testApp.js';

const secrets = createTestSeedSecrets();
const REASON = 'Proche de vos lectures récentes.';

// Recommandeur simulé : enregistre chaque contexte reçu ; son comportement est
// modifiable test par test (par défaut : les 3 premiers candidats).
function createFakeRecommender() {
  const fake = {
    enabled: true,
    calls: [],
    behavior: (context) => context.candidates.slice(0, 3).map(({ isbn }) => ({ isbn, reason: REASON })),
    async recommend(context) {
      fake.calls.push(structuredClone(context));
      return fake.behavior(context);
    },
  };
  return fake;
}

describe('Recommandations IA (OpenAI simulé)', { skip }, () => {
  const fake = createFakeRecommender();
  const { app, logLines } = createTestApp({ encryptionKey: secrets.encryptionKey, options: { recommender: fake } });
  let tempDatabase;
  const cookies = {};
  const ids = {};

  const cookieOf = (response) => response.headers['set-cookie'][0].split(';')[0];
  const login = (target, email) =>
    request(target).post('/api/auth/login').set('Origin', TEST_ORIGIN).send({ email, password: secrets.accountPassword });
  const get = (url, cookie, target = app) => request(target).get(url).set('Cookie', cookie ?? '');
  const post = (url, cookie, body, target = app) => {
    const pending = request(target).post(url).set('Origin', TEST_ORIGIN).set('Cookie', cookie ?? '');
    return body === undefined ? pending : pending.send(body);
  };
  const countFor = async (clientId) =>
    (await getPool().query('SELECT count(*)::int AS n FROM suggestions WHERE id_client = $1', [clientId])).rows[0].n;

  before(async () => {
    tempDatabase = await createTempDatabase();
    await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets });
    createPool(tempDatabase.appUrl);
    cookies.librarian = cookieOf(await login(app, LIBRARIAN_EMAIL));
    for (const name of ['alice', 'bruno', 'chloe', 'david', 'emma']) {
      cookies[name] = cookieOf(await login(app, CLIENTS[name].email));
      ids[name] = (await get('/api/me', cookies[name])).body.id;
    }
  });

  after(async () => {
    await closePool();
    await tempDatabase?.drop();
  });

  beforeEach(() => {
    fake.calls.length = 0;
    fake.behavior = (context) => context.candidates.slice(0, 3).map(({ isbn }) => ({ isbn, reason: REASON }));
  });

  describe('droits', () => {
    const routes = [
      ['get', '/api/me/recommendations/quota'],
      ['post', '/api/me/recommendations'],
      ['get', '/api/me/recommendations'],
    ];

    it('refuse un visiteur (401) et le bibliothécaire (403), sans appeler l\'IA', async () => {
      for (const [method, url] of routes) {
        const anonymous = method === 'get' ? await get(url) : await post(url);
        assert.equal(anonymous.status, 401, `${method} ${url}`);
        const librarian = method === 'get' ? await get(url, cookies.librarian) : await post(url, cookies.librarian);
        assert.equal(librarian.status, 403, `${method} ${url}`);
      }
      assert.equal(fake.calls.length, 0);
    });

    it("refuse tout paramètre : l'identité vient de la session (AB4)", async () => {
      const withClientId = await post('/api/me/recommendations', cookies.bruno, { clientId: ids.alice });
      assert.equal(withClientId.status, 400);
      assert.equal((await post(`/api/me/recommendations?clientId=${ids.alice}`, cookies.bruno)).status, 400);
      assert.equal((await get(`/api/me/recommendations/quota?clientId=${ids.alice}`, cookies.bruno)).status, 400);
      assert.equal((await get(`/api/me/recommendations?clientId=${ids.alice}`, cookies.bruno)).status, 400);
      assert.equal(fake.calls.length, 0);
      assert.equal(await countFor(ids.bruno), 2, 'aucune demande décomptée');
    });
  });

  describe('quota', () => {
    it('donne le quota restant du client connecté (Bruno : 1 demande sur 3 dans les 24 h)', async () => {
      const response = await get('/api/me/recommendations/quota', cookies.bruno);
      assert.equal(response.status, 200);
      assert.deepEqual(response.body, { used: 1, remaining: 2, limit: 3, nextAvailableAt: null });
    });

    it('indique quand une demande se libère si le quota est épuisé (Alice : 3/3)', async () => {
      const { body } = await get('/api/me/recommendations/quota', cookies.alice);
      assert.equal(body.used, 3);
      assert.equal(body.remaining, 0);
      // Plus ancienne demande de la fenêtre : il y a 20 h → libre dans environ 4 h.
      const inHours = (Date.parse(body.nextAvailableAt) - Date.now()) / 3_600_000;
      assert.ok(inHours > 3.9 && inHours < 4.1, `nextAvailableAt dans ${inHours} h`);
    });

    it('refuse une 4e demande avec 429 QUOTA_EXCEEDED et nextAvailableAt, sans appeler l\'IA', async () => {
      const response = await post('/api/me/recommendations', cookies.alice);
      assert.equal(response.status, 429);
      assert.equal(response.body.error.code, 'QUOTA_EXCEEDED');
      assert.match(response.body.error.nextAvailableAt, /^\d{4}-\d{2}-\d{2}T.*Z$/);
      assert.equal(fake.calls.length, 0);
      assert.equal(await countFor(ids.alice), 3);
    });

    it('nouvelle session et nouvelle instance (cookies effacés, autre IP) : quota inchangé (AB5)', async () => {
      // Autre instance de l'API = autre magasin de sessions et autres compteurs
      // en mémoire ; seul le quota en base doit compter.
      const { app: otherApp } = createTestApp({ encryptionKey: secrets.encryptionKey, options: { recommender: fake } });
      const freshCookie = cookieOf(await login(otherApp, CLIENTS.alice.email));
      const response = await post('/api/me/recommendations', freshCookie, undefined, otherApp);
      assert.equal(response.status, 429);
      assert.equal(fake.calls.length, 0);
    });

    it("répond 422 NO_LOAN_HISTORY à un client sans emprunt, sans décompte ni appel", async () => {
      const response = await post('/api/me/recommendations', cookies.chloe);
      assert.equal(response.status, 422);
      assert.equal(response.body.error.code, 'NO_LOAN_HISTORY');
      assert.equal(fake.calls.length, 0);
      assert.equal(await countFor(ids.chloe), 0);
    });

    it('10 demandes simultanées du même client : exactement 3 acceptées (AB3)', async () => {
      const responses = await Promise.all(
        Array.from({ length: 10 }, () => post('/api/me/recommendations', cookies.david)),
      );
      const statuses = responses.map((response) => response.status).sort();
      assert.deepEqual(statuses, [201, 201, 201, 429, 429, 429, 429, 429, 429, 429]);
      const attempts = responses.filter((r) => r.status === 201).map((r) => r.body.suggestion.attempt).sort();
      assert.deepEqual(attempts, [1, 2, 3]);
      assert.equal(await countFor(ids.david), 3);
      assert.equal(fake.calls.length, 3, "l'IA n'est appelée que pour les demandes acceptées");
    });
  });

  describe('demande de recommandations', () => {
    it("enregistre la suggestion et ses livres (Associer), en écartant les ISBN invalides (AB7)", async () => {
      const invented = '9780000000002';
      fake.behavior = (context) => [
        { isbn: context.candidates[0].isbn, reason: REASON },
        { isbn: invented, reason: 'Inventé' },
        { isbn: isbnFor(10), reason: 'Déjà emprunté par Bruno' },
        { isbn: isbnFor(19), reason: 'Livre retiré' },
        { isbn: context.candidates[1].isbn, reason: 'Second choix.' },
        { isbn: context.candidates[0].isbn, reason: 'Doublon' },
      ];
      const response = await post('/api/me/recommendations', cookies.bruno);
      assert.equal(response.status, 201);
      const { suggestion } = response.body;
      assert.equal(suggestion.attempt, 2);
      assert.equal(suggestion.remaining, 1);
      assert.match(suggestion.createdAt, /Z$/);
      const [first, second] = fake.calls[0].candidates;
      assert.deepEqual(suggestion.books.map((book) => book.isbn), [first.isbn, second.isbn]);
      assert.deepEqual(Object.keys(suggestion.books[0]).sort(), ['authors', 'available', 'category', 'isbn', 'reason', 'title']);
      assert.equal(suggestion.books[0].reason, REASON);
      assert.equal(typeof suggestion.books[0].available, 'boolean');

      const { rows } = await getPool().query('SELECT isbn FROM associer WHERE id_suggestion = $1 ORDER BY isbn', [suggestion.id]);
      assert.deepEqual(rows.map((row) => row.isbn), [first.isbn, second.isbn].sort());
    });

    it("n'envoie à l'IA que des titres, catégories et ISBN : aucune donnée personnelle", async () => {
      await post('/api/me/recommendations', cookies.emma);
      const [context] = fake.calls;
      assert.deepEqual(Object.keys(context).sort(), ['candidates', 'history']);
      for (const item of context.history) assert.deepEqual(Object.keys(item).sort(), ['category', 'title']);
      for (const item of context.candidates) assert.deepEqual(Object.keys(item).sort(), ['category', 'isbn', 'title']);
      const sent = JSON.stringify(context);
      for (const forbidden of [ids.emma, CLIENTS.emma.email, CLIENTS.emma.nom, CLIENTS.emma.prenom, 'example.test']) {
        assert.ok(!sent.includes(forbidden), `donnée personnelle transmise : ${forbidden}`);
      }
    });

    it('propose seulement des livres jamais empruntés, non retirés et ayant des exemplaires', async () => {
      // Emma a emprunté les livres 13, 16 et 19 (seed).
      await post('/api/me/recommendations', cookies.emma);
      const candidates = fake.calls[0].candidates.map((candidate) => candidate.isbn);
      for (const excluded of [13, 16, 19, 9]) assert.ok(!candidates.includes(isbnFor(excluded)), `livre ${excluded}`);
      assert.ok(candidates.length > 0 && candidates.length <= 100);
      // Ses catégories lues (Jeunesse, Sciences, Histoire) passent en premier.
      const firstCategories = new Set(fake.calls[0].candidates.slice(0, 3).map((candidate) => candidate.category));
      for (const category of firstCategories) assert.ok(['Jeunesse', 'Sciences', 'Histoire'].includes(category), category);
    });

    it("échec de l'IA : 503 AI_UNAVAILABLE, demande décomptée et visible sans livre dans l'historique", async () => {
      fake.behavior = () => { throw new AiUnavailableError('timeout'); };
      const before = await countFor(ids.emma);
      const response = await post('/api/me/recommendations', cookies.emma);
      assert.equal(response.status, 503);
      assert.equal(response.body.error.code, 'AI_UNAVAILABLE');
      assert.equal(await countFor(ids.emma), before + 1);
      const history = await get('/api/me/recommendations', cookies.emma);
      assert.deepEqual(history.body.items[0].books, []);
      assert.ok(logLines.some((line) => line.includes('"ai_unavailable"') && line.includes('"timeout"')));
    });

    it('réponse sans aucun ISBN valide : traitée comme un échec (503, décomptée)', async () => {
      // Emma a épuisé son quota : on utilise un nouveau client inscrit pour l'occasion.
      const created = await post('/api/clients', cookies.librarian, {
        nationalNumber: '99.13.20-020.95', lastName: 'Essai', firstName: 'Iris', street: 'Rue des Tests',
        number: '3', postalCode: '1000', city: 'Bruxelles', email: 'iris.essai@example.test',
      });
      assert.equal(created.status, 201);
      const irisId = created.body.client.id;
      const today = (await getPool().query('SELECT current_date::text AS d')).rows[0].d;
      assert.equal((await post('/api/loans', cookies.librarian, { isbn: isbnFor(14), clientId: irisId, loanDate: today })).status, 201);
      const irisTemp = cookieOf(await request(app).post('/api/auth/login').set('Origin', TEST_ORIGIN)
        .send({ email: 'iris.essai@example.test', password: created.body.temporaryPassword }));
      // Mot de passe provisoire : à changer avant toute autre action (7.4).
      const iris = cookieOf(await post('/api/auth/password', irisTemp, {
        currentPassword: created.body.temporaryPassword, newPassword: 'Iris-choisit-son-mot-de-passe',
      }));

      fake.behavior = () => [{ isbn: '9780000000002', reason: 'Inventé' }, { isbn: isbnFor(14), reason: 'Déjà lu' }];
      const response = await post('/api/me/recommendations', iris);
      assert.equal(response.status, 503);
      assert.equal(await countFor(irisId), 1);
      assert.equal((await getPool().query('SELECT count(*)::int AS n FROM associer a JOIN suggestions s USING (id_suggestion) WHERE s.id_client = $1', [irisId])).rows[0].n, 0);
    });
  });

  describe('historique', () => {
    it('liste les suggestions du client, des plus récentes aux plus anciennes, avec leurs livres', async () => {
      const response = await get('/api/me/recommendations?page=1&pageSize=2', cookies.bruno);
      assert.equal(response.status, 200);
      assert.equal(response.body.total, 3);
      assert.equal(response.body.items.length, 2);
      assert.equal(response.body.page, 1);
      const [latest, previous] = response.body.items;
      assert.ok(Date.parse(latest.createdAt) > Date.parse(previous.createdAt));
      assert.equal(latest.books.length, 2);
      assert.deepEqual(Object.keys(latest.books[0]).sort(), ['authors', 'available', 'category', 'isbn', 'title']);
      // Suggestion du seed (il y a 4 h) : livres 16, 10 et 9.
      assert.deepEqual(previous.books.map((book) => book.isbn).sort(), [isbnFor(16), isbnFor(10), isbnFor(9)].sort());
      assert.equal(previous.books.find((book) => book.isbn === isbnFor(9)).available, false, 'livre sans exemplaire');
    });

    it("ne montre jamais les suggestions d'un autre client (AB1)", async () => {
      const { body } = await get('/api/me/recommendations?pageSize=100', cookies.chloe);
      assert.equal(body.total, 0);
      assert.deepEqual(body.items, []);
    });

    it('refuse une pagination invalide', async () => {
      assert.equal((await get('/api/me/recommendations?pageSize=1000', cookies.bruno)).status, 400);
      assert.equal((await get('/api/me/recommendations?page=0', cookies.bruno)).status, 400);
    });
  });

  describe('service désactivé et limite globale', () => {
    it("sans clé OpenAI : 503 sans décompte (le client ne perd pas son quota)", async () => {
      const { app: disabledApp } = createTestApp({
        encryptionKey: secrets.encryptionKey,
        options: { recommender: createDisabledRecommender() },
      });
      const cookie = cookieOf(await login(disabledApp, CLIENTS.chloe.email));
      // Chloé n'a pas d'emprunt, mais le refus vient avant : rien n'est lu ni décompté.
      const response = await post('/api/me/recommendations', cookie, undefined, disabledApp);
      assert.equal(response.status, 503);
      assert.equal(response.body.error.code, 'AI_UNAVAILABLE');
      assert.equal(await countFor(ids.chloe), 0);
    });

    it('limite globale atteinte : 503 sans décompte ni appel (AB8)', async () => {
      const limitedFake = createFakeRecommender();
      const { app: limitedApp } = createTestApp({
        encryptionKey: secrets.encryptionKey,
        options: { recommender: limitedFake, aiRateLimit: { limit: 0 } },
      });
      const cookie = cookieOf(await login(limitedApp, CLIENTS.bruno.email));
      const before = await countFor(ids.bruno);
      const response = await post('/api/me/recommendations', cookie, undefined, limitedApp);
      assert.equal(response.status, 503);
      assert.equal(limitedFake.calls.length, 0);
      assert.equal(await countFor(ids.bruno), before);
    });
  });

  it("le journal ne contient ni prompt, ni réponse de l'IA, ni donnée personnelle", () => {
    const journal = logLines.join('\n');
    for (const forbidden of ['example.test', REASON, 'candidates', 'Les Jardins de brume', CLIENTS.bruno.nom]) {
      assert.ok(!journal.includes(forbidden), `trouvé dans le journal : ${forbidden}`);
    }
  });
});
