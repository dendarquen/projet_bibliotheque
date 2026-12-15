// Tests unitaires du contrôle et du masquage du numéro national (F4, AB17).

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CLIENTS } from '../src/db/seed/dataset.js';
import { isValidNationalNumber, maskNationalNumber } from '../src/domain/nationalNumber.js';

describe('Numéro national', () => {
  it('accepte les numéros fictifs du seed, avec ou sans séparateurs', () => {
    for (const client of Object.values(CLIENTS)) {
      assert.ok(isValidNationalNumber(client.numeroNational), client.prenom);
      assert.ok(isValidNationalNumber(client.numeroNational.replace(/\D/g, '')), client.prenom);
    }
  });

  it('accepte la variante « née à partir de 2000 » (préfixe 2 dans le calcul)', () => {
    // Clé calculée sur « 2 » + 9 chiffres, comme pour une naissance en 2000 ou après.
    const body = '001010100';
    const check = String(97 - Number(BigInt(`2${body}`) % 97n)).padStart(2, '0');
    assert.ok(isValidNationalNumber(body + check));
  });

  it('refuse une mauvaise clé, une mauvaise longueur ou des lettres', () => {
    for (const value of ['99.13.01-001.06', '9913010010', '991301001055', 'ab.cd.ef-ghi.jk', '']) {
      assert.ok(!isValidNationalNumber(value), value);
    }
  });

  it('ne laisse visibles que les 3 derniers chiffres', () => {
    assert.equal(maskNationalNumber('99.13.01-001.05'), '••••••••-105');
  });
});
