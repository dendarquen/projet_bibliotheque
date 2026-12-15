// Tests du client HTTP.
// Pourquoi simuler fetch : on vérifie le comportement face à chaque situation
// du contrat d'API (succès, erreur typée, réponse invalide, panne, délai) sans
// backend ni donnée réelle (docs/rules/development.md).

import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, http, request, resolveBaseUrl, setUnauthenticatedHandler } from '../src/api/httpClient.js';

function jsonResponse(status, body) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setUnauthenticatedHandler(null);
});

describe('request', () => {
  it('appelle /api avec le cookie de session et renvoie le JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { status: 'ok' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(http.get('/health')).resolves.toEqual({ status: 'ok' });

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/health');
    expect(options.credentials).toBe('include');
    expect(options.headers['Content-Type']).toBeUndefined();
  });

  it('envoie un corps JSON avec le bon Content-Type', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(201, { id: 1 }));
    vi.stubGlobal('fetch', fetchMock);

    await http.post('/books', { title: 'Titre fictif' });

    const [, options] = fetchMock.mock.calls[0];
    expect(options.method).toBe('POST');
    expect(options.headers['Content-Type']).toBe('application/json');
    expect(options.body).toBe('{"title":"Titre fictif"}');
  });

  it('renvoie null pour une réponse 204', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    await expect(http.post('/auth/logout')).resolves.toBeNull();
  });

  it("transforme une erreur du contrat en ApiError portant son code et ses champs", async () => {
    const error = { code: 'VALIDATION_ERROR', message: 'Entrée invalide.', fields: { email: 'Format invalide.' } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(400, { error })));

    await expect(http.post('/auth/login', {})).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      code: 'VALIDATION_ERROR',
      fields: { email: 'Format invalide.' },
    });
  });

  it("n'affiche jamais une réponse d'erreur hors contrat (page HTML de proxy)", async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Bad Gateway</html>', { status: 502 })));

    const failure = await http.get('/health').catch((error) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure.code).toBe('INTERNAL_ERROR');
    expect(failure.message).not.toContain('<html>');
  });

  it('signale une réponse 200 qui n\'est pas du JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('pas du json', { status: 200 })));
    await expect(http.get('/health')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('prévient le gestionnaire global sur un 401', async () => {
    const handler = vi.fn();
    setUnauthenticatedHandler(handler);
    const error = { code: 'UNAUTHENTICATED', message: 'Session expirée.' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(401, { error })));

    await expect(http.get('/auth/me')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(handler).toHaveBeenCalledOnce();
  });

  it('signale un serveur injoignable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(http.get('/health')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('abandonne après le délai maximal', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url, { signal }) => new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      })),
    );
    await expect(request('/health', { timeoutMs: 20 })).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it("propage une annulation volontaire sans la transformer en erreur affichable", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url, { signal }) => new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      })),
    );
    const controller = new AbortController();
    const pending = http.get('/health', { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('refuse un chemin qui ne commence pas par /', async () => {
    await expect(request('health')).rejects.toThrow(/Chemin d'API invalide/);
  });
});

describe('resolveBaseUrl', () => {
  it('utilise /api par défaut et retire la barre finale', () => {
    expect(resolveBaseUrl(undefined)).toBe('/api');
    expect(resolveBaseUrl('/api/')).toBe('/api');
  });

  it('refuse une URL absolue ou vers un autre site', () => {
    expect(() => resolveBaseUrl('https://exemple.test/api')).toThrow();
    expect(() => resolveBaseUrl('//exemple.test/api')).toThrow();
  });
});
