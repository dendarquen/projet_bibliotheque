// @vitest-environment jsdom
// Tests de l'écran « Mes recommandations » (jalon 6, F6).
//
// L'API est simulée (aucun backend, aucun appel à l'IA) : on vérifie
// l'affichage du quota, l'absence de double demande, les messages de chaque
// code d'erreur du contrat (422, 429 avec nextAvailableAt, 503), l'affichage
// littéral du texte de l'IA (jamais de HTML interprété) et l'historique.

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/httpClient.js';
import { MyRecommendationsPage } from '../src/pages/MyRecommendationsPage.jsx';
import { formatDateTime } from '../src/utils/dates.js';

vi.mock('../src/api/recommendationsApi.js', () => ({
  fetchQuota: vi.fn(),
  fetchRecommendationHistory: vi.fn(),
  requestRecommendations: vi.fn(),
}));

const api = await import('../src/api/recommendationsApi.js');

const BOOK = {
  isbn: '9791099999030', title: 'Une saison à Valdorne', category: 'Roman', authors: ['Margaux Aubin'], available: true,
};
const emptyHistory = { items: [], page: 1, pageSize: 5, total: 0 };
const quota = (used, nextAvailableAt = null) => ({ used, remaining: 3 - used, limit: 3, nextAvailableAt });

function renderPage({ quotaValue = quota(1), history = emptyHistory } = {}) {
  api.fetchQuota.mockResolvedValue(quotaValue);
  api.fetchRecommendationHistory.mockResolvedValue(history);
  return render(
    <MemoryRouter>
      <MyRecommendationsPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Mes recommandations', () => {
  it('affiche le quota restant', async () => {
    renderPage();
    expect(await screen.findByText('2 sur 3')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Demander des recommandations' }).disabled).toBe(false);
    expect(await screen.findByText("Aucune demande pour l'instant.")).toBeTruthy();
  });

  it('quota atteint : bouton désactivé et heure de la prochaine demande', async () => {
    const next = '2026-12-16T15:30:00Z';
    renderPage({ quotaValue: quota(3, next) });
    expect(await screen.findByText(new RegExp(`Prochaine demande possible le ${formatDateTime(next)}`))).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Demander des recommandations' }).disabled).toBe(true);
  });

  it("présente les livres proposés ; le texte de l'IA est affiché tel quel, jamais comme du HTML", async () => {
    const hostile = '<img src=x onerror=alert(1)> Un roman proche de vos lectures.';
    api.requestRecommendations.mockResolvedValue({
      suggestion: {
        id: 7, createdAt: '2026-12-16T10:00:00Z', attempt: 2, remaining: 1,
        books: [
          { ...BOOK, reason: hostile },
          { ...BOOK, isbn: '9791099999061', title: 'Le Quai des silences', available: false, reason: 'Policier.' },
        ],
      },
    });
    const { container } = renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Demander des recommandations' }));

    const results = await screen.findByRole('region', { name: 'Livres proposés' });
    expect(within(results).getByText(hostile)).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
    expect(within(results).getByRole('link', { name: BOOK.title }).getAttribute('href')).toBe(`/catalogue/${BOOK.isbn}`);
    expect(within(results).getByText('Disponible')).toBeTruthy();
    expect(within(results).getByText('Indisponible')).toBeTruthy();
    expect(within(results).getByText(/Il vous reste 1 demande\(s\)/)).toBeTruthy();
    // Quota et historique relus après la demande.
    expect(api.fetchQuota).toHaveBeenCalledTimes(2);
    expect(api.fetchRecommendationHistory).toHaveBeenCalledTimes(2);
  });

  it("n'envoie qu'une demande malgré un double clic", async () => {
    let resolve;
    api.requestRecommendations.mockReturnValue(new Promise((done) => { resolve = done; }));
    renderPage();
    const button = await screen.findByRole('button', { name: 'Demander des recommandations' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(api.requestRecommendations).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Demande en cours…' }).disabled).toBe(true);
    expect(screen.getByText(/cela peut prendre quelques secondes/)).toBeTruthy();
    resolve({ suggestion: { id: 1, createdAt: '2026-12-16T10:00:00Z', attempt: 1, remaining: 2, books: [{ ...BOOK, reason: 'r' }] } });
    expect(await screen.findByRole('region', { name: 'Livres proposés' })).toBeTruthy();
  });

  it.each([
    [new ApiError({ status: 422, code: 'NO_LOAN_HISTORY', message: 'x' }), /empruntez d'abord un livre/],
    [new ApiError({ status: 503, code: 'AI_UNAVAILABLE', message: 'x' }), /indisponible pour le moment/],
    [new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Connexion impossible.' }), /Connexion impossible\./],
  ])('affiche le message adapté au code %#', async (error, expected) => {
    api.requestRecommendations.mockRejectedValue(error);
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Demander des recommandations' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(expected);
    expect(api.fetchQuota).toHaveBeenCalledTimes(2);
  });

  it("429 : indique quand réessayer, d'après nextAvailableAt de l'erreur", async () => {
    const next = '2026-12-16T18:00:00Z';
    // Corps d'erreur du contrat, tel que httpClient le transforme en ApiError.
    api.requestRecommendations.mockRejectedValue(new ApiError({
      status: 429, code: 'QUOTA_EXCEEDED', message: 'Limite atteinte.', nextAvailableAt: next,
    }));
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Demander des recommandations' }));
    expect((await screen.findByRole('alert')).textContent).toContain(formatDateTime(next));
  });

  it("présente l'historique, y compris une demande restée sans proposition", async () => {
    renderPage({
      history: {
        items: [
          { id: 9, createdAt: '2026-12-16T09:00:00Z', attempt: 2, books: [] },
          { id: 8, createdAt: '2026-12-15T09:00:00Z', attempt: 1, books: [BOOK] },
        ],
        page: 1, pageSize: 5, total: 2,
      },
    });
    expect(await screen.findByText(/le service était indisponible lors de cette demande/)).toBeTruthy();
    expect(screen.getByRole('link', { name: BOOK.title })).toBeTruthy();
    expect(screen.getByText(/n° 2 sur 3 en 24 heures/)).toBeTruthy();
    // Pas de justification dans l'historique (le contrat ne la conserve pas).
    expect(api.fetchRecommendationHistory).toHaveBeenCalledWith({ page: 1 }, expect.anything());
  });
});

describe('Erreur réseau au chargement (jalon 7)', () => {
  it("propose « Réessayer » et recharge l'historique sans recharger la page", async () => {
    api.fetchQuota.mockResolvedValue(quota(1));
    api.fetchRecommendationHistory
      .mockRejectedValueOnce(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Impossible de joindre le serveur.' }))
      .mockResolvedValue(emptyHistory);
    render(<MemoryRouter><MyRecommendationsPage /></MemoryRouter>);
    expect((await screen.findByRole('alert')).textContent).toBe('Impossible de joindre le serveur.');
    await userEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText("Aucune demande pour l'instant.")).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('ApiError', () => {
  it('conserve les champs supplémentaires du contrat (ex. nextAvailableAt)', () => {
    const error = new ApiError({ status: 429, code: 'QUOTA_EXCEEDED', message: 'm', nextAvailableAt: '2026-12-16T18:00:00Z' });
    expect(error.details).toEqual({ nextAvailableAt: '2026-12-16T18:00:00Z' });
    expect(error.code).toBe('QUOTA_EXCEEDED');
  });
});
