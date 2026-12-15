// Contrôle d'intégration : les données fictives générées par le seed sont-elles
// visibles via l'API, avec le format attendu par le frontend ? (jalons 2 et 4)
//
// Comment : exécute les VRAIS modules d'API du frontend contre un backend en
// marche. Lancer avec INTEGRATION_API_ORIGIN (ex. http://localhost:5173 pour
// passer par le proxy Vite, ou http://localhost:3000 directement) ; sans cette
// variable, le test est ignoré.
// Pourquoi : les tests unitaires simulent l'API ; seul ce contrôle prouve que
// les deux projets parlent réellement la même version du contrat.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fetchAuthors, fetchBook, fetchBooks, fetchCategories } from '../../src/api/catalogApi.js';

const origin = process.env.INTEGRATION_API_ORIGIN;

describe.skipIf(!origin)('Catalogue via le backend réel', () => {
  beforeAll(() => {
    // Les modules d'API utilisent des chemins relatifs (/api/…), comme dans le
    // navigateur ; on préfixe ici l'origine du serveur à contrôler.
    const realFetch = globalThis.fetch;
    vi.stubGlobal('fetch', (path, options) => realFetch(`${origin}${path}`, options));
  });

  afterAll(() => vi.unstubAllGlobals());

  it('expose les catégories générées', async () => {
    const { items } = await fetchCategories();
    expect(items.length).toBeGreaterThan(0);
    expect(items[0]).toEqual({ id: expect.any(Number), name: expect.any(String) });
  });

  it('expose des livres disponibles et indisponibles, paginés', async () => {
    const page = await fetchBooks({ page: 1, pageSize: 100 });
    expect(page.total).toBeGreaterThan(0);
    expect(page.items.some((book) => book.available)).toBe(true);
    expect(page.items.some((book) => !book.available)).toBe(true);
    expect(Object.keys(page.items[0]).sort()).toEqual(['authors', 'available', 'category', 'isbn', 'title']);
  });

  it('filtre réellement par catégorie', async () => {
    const { items: categories } = await fetchCategories();
    const books = await fetchBooks({ category: categories[0].id, pageSize: 100 });
    expect(books.items.every((book) => book.category === categories[0].name)).toBe(true);
  });

  // Jalon 4 : formats ajoutés au contrat le 2026-12-15.
  it("renvoie le détail d'un livre au format du contrat", async () => {
    const { items } = await fetchBooks({ pageSize: 1 });
    const book = await fetchBook(items[0].isbn);
    expect(Object.keys(book).sort()).toEqual(['authors', 'available', 'availableCopies', 'category', 'isbn', 'title', 'totalCopies']);
    expect(book.category).toEqual({ id: expect.any(Number), name: expect.any(String) });
    expect(book.totalCopies).toBeGreaterThanOrEqual(book.availableCopies);
    for (const author of book.authors) {
      expect(Object.keys(author).sort()).toEqual(['firstName', 'id', 'lastName']);
    }
  });

  it('pagine les auteurs au format du contrat', async () => {
    const page = await fetchAuthors({ pageSize: 5 });
    expect(page).toEqual({ items: expect.any(Array), page: 1, pageSize: 5, total: expect.any(Number) });
    expect(Object.keys(page.items[0]).sort()).toEqual(['firstName', 'id', 'lastName']);
  });

  it('refuse les livres retirés à un visiteur (401)', async () => {
    await expect(fetchBooks({ includeRetired: true })).rejects.toMatchObject({ status: 401 });
  });
});
