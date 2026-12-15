// @vitest-environment jsdom
// Tests de l'écran catalogue dans un DOM simulé (jsdom), API simulée.
//
// Pourquoi sans bibliothèque de test supplémentaire : react-dom et `act`
// suffisent pour monter l'écran et attendre ses mises à jour ; Testing Library
// n'est pas encore validée comme dépendance.

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/httpClient.js';
import { CatalogPage } from '../src/pages/CatalogPage.jsx';

vi.mock('../src/api/catalogApi.js', () => ({
  fetchCategories: vi.fn(),
  fetchBooks: vi.fn(),
}));
const { fetchBooks, fetchCategories } = await import('../src/api/catalogApi.js');

// Indique à React que les mises à jour sont pilotées par act() (évite les
// avertissements dans la console de test).
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  fetchCategories.mockResolvedValue({ items: [{ id: 1, name: 'Roman' }, { id: 2, name: 'Policier' }] });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
});

async function renderAt(url) {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/catalogue" element={<CatalogPage />} />
        </Routes>
      </MemoryRouter>,
    );
  });
}

function booksPage(items, { page = 1, total = items.length } = {}) {
  return { items, page, pageSize: 10, total };
}

const availableBook = { isbn: '9791099999011', title: 'Les Jardins de brume', category: 'Roman', authors: ['Léonie Martel'], available: true };
const unavailableBook = { isbn: '9791099999042', title: "L'Horloger de minuit", category: 'Policier', authors: [], available: false };

describe('CatalogPage', () => {
  it('affiche les livres avec leur disponibilité en texte', async () => {
    fetchBooks.mockResolvedValue(booksPage([availableBook, unavailableBook]));
    await renderAt('/catalogue');

    expect(container.textContent).toContain('Les Jardins de brume');
    expect(container.textContent).toContain('Disponible');
    expect(container.textContent).toContain('Indisponible');
    expect(container.textContent).toContain('Auteur inconnu');
    expect(container.querySelectorAll('select option')).toHaveLength(3);
  });

  it("lit les critères dans l'URL et les transmet à l'API", async () => {
    fetchBooks.mockResolvedValue(booksPage([], { page: 2 }));
    await renderAt('/catalogue?q=brume&category=1&page=2');

    expect(fetchBooks).toHaveBeenCalledWith({ q: 'brume', category: '1', page: 2 }, expect.anything());
    expect(container.querySelector('#catalog-q').value).toBe('brume');
  });

  it('demande la page suivante au clic', async () => {
    fetchBooks.mockResolvedValue(booksPage([availableBook], { total: 25 }));
    await renderAt('/catalogue');

    const next = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Page suivante');
    await act(async () => next.click());

    expect(fetchBooks).toHaveBeenLastCalledWith({ q: '', category: '', page: 2 }, expect.anything());
  });

  it('affiche littéralement un titre contenant du HTML (pas d\'exécution)', async () => {
    const malicious = { ...availableBook, title: '<img src=x onerror="alert(1)">' };
    fetchBooks.mockResolvedValue(booksPage([malicious]));
    await renderAt('/catalogue');

    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror="alert(1)">');
  });

  it("annonce l'erreur de l'API dans une alerte", async () => {
    fetchBooks.mockRejectedValue(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Le serveur est injoignable.' }));
    await renderAt('/catalogue');

    expect(container.querySelector('[role="alert"]').textContent).toBe('Le serveur est injoignable.');
  });

  it('indique clairement une recherche sans résultat', async () => {
    fetchBooks.mockResolvedValue(booksPage([]));
    await renderAt('/catalogue?q=introuvable');

    expect(container.textContent).toContain('Aucun livre ne correspond à votre recherche.');
  });
});
