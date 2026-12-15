// Tests unitaires de la validation des ISBN (F3).
// Pourquoi des ISBN réels de référence : ils prouvent que le calcul de la clé
// de contrôle suit la norme, pas seulement notre propre interprétation.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isbnEquivalents, isValidIsbn, normalizeIsbn } from '../src/domain/isbn.js';
import { isbnFor } from '../src/db/seed/dataset.js';

describe('ISBN', () => {
  it('normalise tirets, espaces et « x » minuscule', () => {
    assert.equal(normalizeIsbn(' 0-8044-2957-x '), '080442957X');
  });

  it('accepte des ISBN-10 et ISBN-13 valides', () => {
    for (const isbn of ['0306406152', '080442957X', '9780306406157', isbnFor(1), isbnFor(20)]) {
      assert.ok(isValidIsbn(isbn), isbn);
    }
  });

  it('refuse une clé de contrôle fausse, deux chiffres inversés, une mauvaise longueur ou un préfixe inconnu', () => {
    for (const isbn of ['0306406153', '0306406125', '9780306406158', '9780036406157', '030640615', '97803064061570', '9770306406150', 'X306406152', '03064061X2', '']) {
      assert.ok(!isValidIsbn(isbn), isbn);
    }
  });

  it("calcule l'écriture équivalente ISBN-10 ↔ ISBN-13 (978)", () => {
    assert.deepEqual(isbnEquivalents('0306406152'), ['0306406152', '9780306406157']);
    assert.deepEqual(isbnEquivalents('9780306406157'), ['9780306406157', '0306406152']);
    assert.deepEqual(isbnEquivalents('9780804429573'), ['9780804429573', '080442957X']);
    // Un ISBN en 979 n'a pas d'équivalent en 10 chiffres.
    assert.deepEqual(isbnEquivalents(isbnFor(1)), [isbnFor(1)]);
  });
});
