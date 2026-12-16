// Contrôle d'intégration des recommandations (jalon 6) contre le backend réel.
//
// Comment : exécute les VRAIS modules d'API du frontend, connecté en client
// fictif du seed (Bruno). Lancer avec INTEGRATION_API_ORIGIN et le mot de passe
// des comptes de test dans SEED_ACCOUNT_PASSWORD, par exemple :
//   node --env-file=../../.env node_modules/vitest/vitest.mjs run tests/integration
// (le .env racine est chargé par Node sans être affiché). Sans ces variables,
// le test est ignoré.
// Pourquoi : prouver que le frontend et l'API parlent la même version du
// contrat (quota, historique, format d'erreur 503) sans appel réel à OpenAI :
// tant qu'aucune clé n'est configurée, la demande répond 503 sans décompte.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { http } from '../../src/api/httpClient.js';
import { fetchQuota, fetchRecommendationHistory, requestRecommendations } from '../../src/api/recommendationsApi.js';

const origin = process.env.INTEGRATION_API_ORIGIN;
const password = process.env.SEED_ACCOUNT_PASSWORD;
const AI_CONFIGURED = Boolean(process.env.OPENAI_API_KEY);
// Origine de l'interface à simuler (contrôle CSRF) : celle de Vite en
// développement ; celle de l'API elle-même quand elle sert le build (jalon 8).
const frontendOrigin = process.env.INTEGRATION_FRONTEND_ORIGIN ?? 'http://localhost:5173';

describe.skipIf(!origin || !password)('Recommandations via le backend réel', () => {
  beforeAll(async () => {
    // Le navigateur gère le cookie et l'en-tête Origin ; ici on les reproduit :
    // cookie de session conservé en mémoire, Origin du frontend (contrôle CSRF).
    const realFetch = globalThis.fetch;
    let cookie = '';
    vi.stubGlobal('fetch', async (path, options = {}) => {
      const response = await realFetch(`${origin}${path}`, {
        ...options,
        headers: { ...options.headers, Origin: frontendOrigin, ...(cookie && { Cookie: cookie }) },
      });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      return response;
    });
    await http.post('/auth/login', { email: 'bruno.imaginaire@example.test', password });
  });

  afterAll(() => vi.unstubAllGlobals());

  it('renvoie le quota au format du contrat', async () => {
    const quota = await fetchQuota();
    expect(Object.keys(quota).sort()).toEqual(['limit', 'nextAvailableAt', 'remaining', 'used']);
    expect(quota.limit).toBe(3);
    expect(quota.used + quota.remaining).toBe(3);
  });

  it("renvoie l'historique paginé avec les livres liés", async () => {
    const history = await fetchRecommendationHistory({ page: 1 });
    expect(history).toEqual({ items: expect.any(Array), page: 1, pageSize: 5, total: expect.any(Number) });
    const withBooks = history.items.find((entry) => entry.books.length > 0);
    expect(Object.keys(withBooks).sort()).toEqual(['attempt', 'books', 'createdAt', 'id']);
    expect(Object.keys(withBooks.books[0]).sort()).toEqual(['authors', 'available', 'category', 'isbn', 'title']);
  });

  it.skipIf(AI_CONFIGURED)('sans clé OpenAI : 503 AI_UNAVAILABLE au format du contrat, sans décompte', async () => {
    const before = await fetchQuota();
    await expect(requestRecommendations()).rejects.toMatchObject({ status: 503, code: 'AI_UNAVAILABLE' });
    expect((await fetchQuota()).used).toBe(before.used);
  });
});
