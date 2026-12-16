// Tests de la validation des paramètres de GET /api/books.
// Pourquoi des tests unitaires en plus des tests d'API : chaque cas limite
// (tableau, nombre déguisé, paramètre inconnu) se vérifie ici sans base.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AppError } from '../src/errors.js';
import { parseBookSearchQuery } from '../src/schemas/catalogQuery.js';

function fieldsOf(query) {
  try {
    parseBookSearchQuery(query);
  } catch (error) {
    assert.ok(error instanceof AppError);
    assert.equal(error.code, 'VALIDATION_ERROR');
    return error.fields;
  }
  assert.fail('une erreur de validation était attendue');
}

describe('parseBookSearchQuery', () => {
  it('applique les valeurs par défaut', () => {
    assert.deepEqual(parseBookSearchQuery({}), { search: undefined, categoryId: undefined, page: 1, pageSize: 20, includeRetired: false });
  });

  it('accepte une recherche complète et retire les espaces superflus', () => {
    assert.deepEqual(parseBookSearchQuery({ q: '  brume ', category: '2', page: '3', pageSize: '50' }), {
      search: 'brume', categoryId: 2, page: 3, pageSize: 50, includeRetired: false,
    });
  });

  it('traite une recherche vide comme absente', () => {
    assert.equal(parseBookSearchQuery({ q: '   ' }).search, undefined);
  });

  it('refuse includeRetired sur la route publique, l\'accepte pour le bibliothécaire', () => {
    assert.ok(fieldsOf({ includeRetired: 'true' }).includeRetired);
    assert.equal(parseBookSearchQuery({ includeRetired: 'true' }, { librarian: true }).includeRetired, true);
    assert.throws(() => parseBookSearchQuery({ includeRetired: 'oui' }, { librarian: true }));
  });

  it('refuse un paramètre inconnu', () => {
    assert.ok(fieldsOf({ sort: 'titre' }).sort);
  });

  it('plafonne pageSize à 100 (AB14)', () => {
    assert.ok(fieldsOf({ pageSize: '101' }).pageSize);
    assert.ok(fieldsOf({ pageSize: '0' }).pageSize);
  });

  it('refuse les nombres mal formés ou déguisés', () => {
    for (const page of ['-1', '1.5', '1e2', ' 2', 'abc']) {
      assert.ok(fieldsOf({ page }).page, `page=${page} aurait dû être refusé`);
    }
  });

  // Pourquoi (2026-12-16) : le catalogue envoie désormais la catégorie dès
  // qu'elle est choisie ; une valeur forgée dans l'URL ou les outils du
  // navigateur doit toujours être refusée ici, au serveur.
  it('refuse une catégorie forgée (texte, injection, hors bornes, répétée)', () => {
    for (const category of ['abc', '1 OR 1=1', "1'--", '0', '-1', '1.5', '99999', '']) {
      assert.ok(fieldsOf({ category }).category, `category=${category} aurait dû être refusé`);
    }
    assert.ok(fieldsOf({ category: ['1', '2'] }).category);
  });

  it('refuse une valeur répétée (?q=a&q=b)', () => {
    assert.ok(fieldsOf({ q: ['a', 'b'] }).q);
  });

  it('limite la recherche à 100 caractères', () => {
    assert.ok(fieldsOf({ q: 'x'.repeat(101) }).q);
  });
});
