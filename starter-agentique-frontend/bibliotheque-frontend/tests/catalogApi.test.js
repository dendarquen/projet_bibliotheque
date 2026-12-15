// Tests de la construction des requêtes du catalogue.
// Pourquoi : l'API refuse tout paramètre vide ou inconnu ; une URL mal formée
// ici se traduirait par une erreur 400 visible par l'utilisateur.

import { describe, expect, it } from 'vitest';
import { buildBooksQuery } from '../src/api/catalogApi.js';

describe('buildBooksQuery', () => {
  it('omet les critères vides', () => {
    expect(buildBooksQuery({ q: '  ', category: '', page: 1 })).toBe('page=1&pageSize=10');
  });

  it('inclut recherche, catégorie et page', () => {
    expect(buildBooksQuery({ q: ' brume ', category: '3', page: 2 })).toBe('q=brume&category=3&page=2&pageSize=10');
  });

  it('encode les caractères spéciaux pour qu\'ils ne créent pas de paramètre', () => {
    const query = new URLSearchParams(buildBooksQuery({ q: 'a&page=99#x' }));
    expect(query.get('q')).toBe('a&page=99#x');
    expect(query.get('page')).toBe('1');
  });
});
