// Messages de validation (audit OWASP 10.2 : messages génériques, en français).
//
// Avant correction, un corps absent ou d'un mauvais type renvoyait au client un
// texte anglais de zod (« Invalid input: expected object, received undefined »).
// On vérifie : les messages propres aux champs restent prioritaires, les autres
// sont remplacés par un texte français neutre, et aucune route ne renvoie de
// texte anglais de zod, quel que soit le corps envoyé.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { z } from 'zod';
import { parseOrThrow } from '../src/schemas/validation.js';
import { createTestApp, TEST_ORIGIN } from './helpers/testApp.js';

// Tournures anglaises des messages par défaut de zod.
const ENGLISH = /Invalid|expected|received|Too (big|small)|Unrecognized|must be|Required/;

function fieldsOf(schema, input) {
  try {
    parseOrThrow(schema, input);
  } catch (error) {
    return error.fields;
  }
  throw new Error('entrée acceptée à tort');
}

describe('Messages de validation', () => {
  const schema = z.strictObject({
    email: z.string({ error: 'Adresse e-mail attendue.' }),
    age: z.number().int().max(150),
    code: z.string().regex(/^\d{6}$/),
    role: z.enum(['client', 'bibliothecaire']),
  });

  it('garde les messages propres aux champs', () => {
    assert.equal(fieldsOf(schema, { email: 3, age: 1, code: '123456', role: 'client' }).email, 'Adresse e-mail attendue.');
  });

  it('remplace les messages par défaut de zod par un texte français neutre', () => {
    const fields = fieldsOf(schema, { email: 'a', age: 999, code: 'abc', role: 'pirate', intrus: 1 });
    assert.deepEqual(fields, {
      age: 'Valeur trop longue ou trop grande.',
      code: 'Format invalide.',
      role: 'Valeur non autorisée.',
      intrus: 'Paramètre inconnu.',
    });
    assert.deepEqual(fieldsOf(schema, { email: 'a', age: 'vingt', code: '123456', role: 'client' }), { age: 'Valeur invalide.' });
  });

  it('corps absent ou qui n’est pas un objet : message clair, en français', () => {
    for (const input of [undefined, null, 'texte', 42, []]) {
      assert.deepEqual(fieldsOf(schema, input), { _: 'Corps de requête invalide : un objet JSON est attendu.' }, String(input));
    }
  });

  it('aucune route ne renvoie de texte anglais de zod, quel que soit le corps', async () => {
    const { app } = createTestApp();
    const bodies = [undefined, 'pas du json', '[]', '"texte"', '{"email":42,"password":{"a":1}}', '{"code":12}'];
    const routes = ['/api/auth/login', '/api/auth/login/mfa', '/api/client-errors'];
    for (const route of routes) {
      for (const body of bodies) {
        const call = request(app).post(route).set('Origin', TEST_ORIGIN);
        const response = body === undefined ? await call : await call.set('Content-Type', 'application/json').send(body);
        assert.ok(!ENGLISH.test(JSON.stringify(response.body)), `${route} ${body} → ${JSON.stringify(response.body)}`);
      }
    }
    const books = await request(app).get('/api/books?page=zero&pageSize=-1&intrus=1');
    assert.equal(books.status, 400);
    assert.ok(!ENGLISH.test(JSON.stringify(books.body)), JSON.stringify(books.body));
  });
});
