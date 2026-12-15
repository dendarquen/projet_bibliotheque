// Tests du chiffrement du numéro national et du hachage des mots de passe.
// Pourquoi : une erreur ici exposerait des données sensibles ou rendrait les
// fiches clients illisibles ; ces propriétés doivent être prouvées, pas supposées.

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { describe, it } from 'node:test';
import { createFieldCrypto, normalizeNationalNumber } from '../src/security/fieldCrypto.js';
import { hashPassword, verifyPassword } from '../src/security/password.js';

const crypto = createFieldCrypto(randomBytes(32));
const fictitiousNumber = '99.13.01-001.11';

describe('fieldCrypto', () => {
  it('déchiffre ce qu\'il a chiffré', () => {
    assert.equal(crypto.decrypt(crypto.encrypt(fictitiousNumber)), fictitiousNumber);
  });

  it('ne laisse pas le numéro en clair et varie à chaque chiffrement', () => {
    const first = crypto.encrypt(fictitiousNumber);
    const second = crypto.encrypt(fictitiousNumber);
    assert.ok(!first.toString('latin1').includes('99.13.01'));
    assert.notDeepEqual(first, second);
  });

  it('détecte toute altération des octets stockés', () => {
    const payload = crypto.encrypt(fictitiousNumber);
    payload[payload.length - 1] ^= 0xff;
    assert.throws(() => crypto.decrypt(payload));
  });

  it('refuse de déchiffrer avec une autre clé', () => {
    const otherCrypto = createFieldCrypto(randomBytes(32));
    assert.throws(() => otherCrypto.decrypt(crypto.encrypt(fictitiousNumber)));
  });

  it('donne la même empreinte quelle que soit la mise en forme du numéro', () => {
    assert.equal(normalizeNationalNumber(fictitiousNumber), '99130100111');
    assert.equal(crypto.fingerprint(fictitiousNumber), crypto.fingerprint('99130100111'));
    assert.match(crypto.fingerprint(fictitiousNumber), /^[0-9a-f]{64}$/);
  });
});

describe('password', () => {
  it('produit un haché Argon2id vérifiable, jamais le mot de passe en clair', async () => {
    const hash = await hashPassword('motdepasse-fictif');
    assert.match(hash, /^\$argon2id\$/);
    assert.ok(!hash.includes('motdepasse-fictif'));
    assert.equal(await verifyPassword(hash, 'motdepasse-fictif'), true);
    assert.equal(await verifyPassword(hash, 'mauvais'), false);
  });
});
