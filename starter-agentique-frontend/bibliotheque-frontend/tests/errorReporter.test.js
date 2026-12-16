// Tests de la remontée d'erreurs du frontend (F7, jalon 7).
// Vérifie : rapport au format du contrat, données personnelles effacées
// AVANT l'envoi, chemin sans paramètres, nombre d'envois borné, aucune
// erreur levée si l'envoi échoue (pas de boucle).

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/api/httpClient.js', () => ({ http: { post: vi.fn(async () => null) } }));
const { http } = await import('../src/api/httpClient.js');
const { buildReport, reportError, resetReportedErrorsForTests, scrubText } = await import('../src/api/errorReporter.js');

const NOW = new Date('2026-12-16T10:00:00.000Z');

afterEach(() => {
  vi.clearAllMocks();
  resetReportedErrorsForTests();
});

describe('errorReporter', () => {
  it('construit un rapport au format du contrat', () => {
    expect(buildReport(new TypeError("x is undefined"), { pathname: '/catalogue', now: NOW })).toEqual({
      message: 'TypeError: x is undefined',
      page: '/catalogue',
      timestamp: '2026-12-16T10:00:00.000Z',
    });
  });

  it("efface e-mails, numéros nationaux et identifiants, y compris dans le chemin", () => {
    const report = buildReport(
      new Error('Échec pour alice.fictive@example.test, n° 99.13.01-001.05, client 22222222-2222-4222-8222-222222222222'),
      { pathname: '/gestion/clients/22222222-2222-4222-8222-222222222222', now: NOW },
    );
    expect(report.message).toBe('Error: Échec pour [e-mail], n° [nombre], client [id]');
    expect(report.page).toBe('/gestion/clients/id');
    expect(scrubText('ligne1\nligne2')).toBe('ligne1 ligne2');
  });

  it('borne la longueur du message et ignore une erreur vide', () => {
    expect(buildReport('x'.repeat(900), { pathname: '/', now: NOW }).message).toHaveLength(500);
    expect(buildReport('', { pathname: '/', now: NOW })).toBeNull();
  });

  it("n'envoie pas deux fois la même erreur et s'arrête après 5 rapports", async () => {
    await reportError(new Error('A'), { pathname: '/', now: NOW });
    await reportError(new Error('A'), { pathname: '/', now: NOW });
    for (const letter of 'BCDEFGH') await reportError(new Error(letter), { pathname: '/', now: NOW });
    expect(http.post).toHaveBeenCalledTimes(5);
    expect(http.post).toHaveBeenCalledWith('/client-errors', expect.objectContaining({ message: 'Error: A' }));
  });

  it("ne lève jamais d'erreur si l'envoi échoue", async () => {
    http.post.mockRejectedValueOnce(new Error('réseau coupé'));
    await expect(reportError(new Error('Z'), { pathname: '/', now: NOW })).resolves.toBeUndefined();
  });
});
