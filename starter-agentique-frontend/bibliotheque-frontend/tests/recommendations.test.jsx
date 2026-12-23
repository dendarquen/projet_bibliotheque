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
import { formatDateTime, formatDayLabel, formatTime } from '../src/utils/dates.js';

vi.mock('../src/api/recommendationsApi.js', () => ({
  fetchQuota: vi.fn(),
  fetchRecommendationHistory: vi.fn(),
  requestRecommendations: vi.fn(),
}));

// Liste de souhaits depuis l'historique (2026-12-22) : seule la création est
// simulée ; le reste du module (limites, refusedIsbns) est le vrai.
vi.mock('../src/api/wishlistsApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  createWishlist: vi.fn(),
}));

const api = await import('../src/api/recommendationsApi.js');
const wishApi = await import('../src/api/wishlistsApi.js');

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

  it("présente l'historique par jour, la plus récente ouverte, une demande vide sans alarme", async () => {
    // Dates relatives à « maintenant » : le test reste vrai quel que soit le jour où il tourne.
    const at = (daysAgo, hours, minutes) => {
      const date = new Date();
      date.setDate(date.getDate() - daysAgo);
      date.setHours(hours, minutes, 0, 0);
      return date.toISOString();
    };
    const OTHER = { ...BOOK, isbn: '9791099999061', title: 'Le Quai des silences', available: false };
    const { container } = renderPage({
      history: {
        items: [
          { id: 10, createdAt: at(0, 11, 14), attempt: 2, books: [BOOK, OTHER] },
          { id: 9, createdAt: at(0, 9, 5), attempt: 1, books: [] },
          { id: 8, createdAt: at(1, 18, 30), attempt: 1, books: [BOOK] },
        ],
        page: 1, pageSize: 5, total: 3,
      },
    });

    // Un intertitre par jour.
    const today = await screen.findByRole('region', { name: "Aujourd'hui" });
    const yesterday = screen.getByRole('region', { name: 'Hier' });

    // En-têtes courts : heure à la française et nombre de livres.
    const entries = container.querySelectorAll('details.reco-entry');
    expect(entries).toHaveLength(3);
    expect(within(today).getByText('11 h 14')).toBeTruthy();
    expect(within(today).getByText('2 livres proposés')).toBeTruthy();
    expect(within(today).getByText('9 h 05')).toBeTruthy();
    expect(within(today).getByText('Aucune proposition')).toBeTruthy();
    expect(within(yesterday).getByText('1 livre proposé')).toBeTruthy();

    // Seule la plus récente est ouverte ; les autres restent repliées.
    expect([...entries].map((entry) => entry.open)).toEqual([true, false, false]);

    // Demande vide : message calme, pas d'alerte.
    expect(within(today).getByText("Le service n'a rien pu proposer cette fois-ci.")).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();

    // Cartes : lien vers la fiche, catégorie en étiquette, disponibilité actuelle.
    const firstEntry = within(entries[0]);
    expect(firstEntry.getByRole('heading', { level: 4, name: BOOK.title })).toBeTruthy();
    expect(firstEntry.getByRole('link', { name: OTHER.title }).getAttribute('href')).toBe(`/catalogue/${OTHER.isbn}`);
    expect(firstEntry.getAllByText('Roman')).toHaveLength(2);
    expect(firstEntry.getByText('Indisponible')).toBeTruthy();
    expect(api.fetchRecommendationHistory).toHaveBeenCalledWith({ page: 1 }, expect.anything());
  });

  it("juste après une demande, l'historique reste replié (livres déjà affichés au-dessus)", async () => {
    const createdAt = new Date().toISOString();
    api.requestRecommendations.mockResolvedValue({
      suggestion: { id: 5, createdAt, attempt: 1, remaining: 2, books: [{ ...BOOK, reason: 'r' }] },
    });
    const { container } = renderPage({
      history: { items: [{ id: 5, createdAt, attempt: 1, books: [BOOK] }], page: 1, pageSize: 20, total: 1 },
    });
    await screen.findByText('1 livre proposé');
    expect(container.querySelector('details.reco-entry').open).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Demander des recommandations' }));
    await screen.findByRole('region', { name: 'Livres proposés' });
    expect(container.querySelector('details.reco-entry').open).toBe(false);
  });

  it('sur une page suivante, aucune demande ne s\'ouvre d\'elle-même', async () => {
    const createdAt = new Date().toISOString();
    const { container } = renderPage({
      history: { items: [{ id: 3, createdAt, attempt: 1, books: [BOOK] }], page: 2, pageSize: 1, total: 2 },
    });
    await screen.findByText('1 livre proposé');
    expect(container.querySelector('details.reco-entry').open).toBe(false);
  });
});

// Ajout du 2026-12-22 : cocher des livres de l'historique, puis les enregistrer
// comme liste de souhaits. L'API est simulée : on vérifie ce que la page envoie
// et comment elle réagit aux refus du serveur (qui reste seul juge).
describe('Ajouter dans une liste de souhaits depuis l\'historique', () => {
  const OTHER = { ...BOOK, isbn: '9791099999047', title: 'Les Jardins de Morlaix' };
  const UNAVAILABLE = { ...BOOK, isbn: '9791099999061', title: 'Le Quai des silences', available: false };
  const historyWith = (...entries) => ({
    items: entries.map((books, index) => ({ id: 20 - index, createdAt: new Date().toISOString(), attempt: 1, books })),
    page: 1, pageSize: 5, total: entries.length,
  });
  const choose = (title) => screen.findByRole('checkbox', { name: `Choisir « ${title} » pour une liste de souhaits` });
  const addButton = (count) => screen.getByRole('button', { name: `Ajouter dans une liste de souhaits (${count})` });

  it('case seulement sur un livre disponible ; bouton grisé tant que rien n\'est coché', async () => {
    renderPage({ history: historyWith([BOOK, UNAVAILABLE]) });
    expect(await choose(BOOK.title)).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: new RegExp(UNAVAILABLE.title) })).toBeNull();
    expect(addButton(0).disabled).toBe(true);
    await userEvent.click(await choose(BOOK.title));
    expect(addButton(1).disabled).toBe(false);
  });

  it("envoie seulement les ISBN, dans l'ordre des coches, une seule fois malgré un double clic", async () => {
    let resolve;
    wishApi.createWishlist.mockReturnValue(new Promise((done) => { resolve = done; }));
    renderPage({ history: historyWith([BOOK, OTHER]) });
    await userEvent.click(await choose(OTHER.title));
    await userEvent.click(await choose(BOOK.title));

    const button = addButton(2);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(wishApi.createWishlist).toHaveBeenCalledTimes(1);
    expect(wishApi.createWishlist).toHaveBeenCalledWith([OTHER.isbn, BOOK.isbn]);

    resolve({ wishlist: { id: 'w1', createdAt: '2026-12-22T10:00:00Z', processedAt: null, books: [OTHER, BOOK] } });
    const panel = await screen.findByRole('region', { name: 'Liste de souhaits enregistrée' });
    expect(within(panel).getByText(/2 livres enregistrés/)).toBeTruthy();
    expect(within(panel).getByRole('link', { name: 'Voir mes listes de souhaits' }).getAttribute('href')).toBe('/mon-espace/souhaits');
    // Sélection vidée après l'enregistrement.
    expect((await choose(BOOK.title)).checked).toBe(false);
    expect(addButton(0).disabled).toBe(true);
  });

  it('un même livre présent dans deux demandes est coché partout à la fois', async () => {
    const { container } = renderPage({ history: historyWith([BOOK], [BOOK]) });
    // Deux cases du même nom : on coche la première.
    const [first] = await screen.findAllByRole('checkbox', { name: `Choisir « ${BOOK.title} » pour une liste de souhaits` });
    await userEvent.click(first);
    const boxes = container.querySelectorAll('.reco-card-select input');
    expect(boxes).toHaveLength(2);
    expect([...boxes].every((box) => box.checked)).toBe(true);
    expect(addButton(1)).toBeTruthy();
  });

  it('au plus 10 livres : les autres cases sont grisées', async () => {
    const books = Array.from({ length: 11 }, (_, index) => ({
      ...BOOK, isbn: `97910999991${String(index).padStart(2, '0')}`, title: `Livre fictif ${index + 1}`,
    }));
    const { container } = renderPage({ history: historyWith(books) });
    await choose('Livre fictif 1');
    const boxes = [...container.querySelectorAll('.reco-card-select input')];
    for (const box of boxes.slice(0, 10)) await userEvent.click(box);
    expect(boxes[10].disabled).toBe(true);
    expect(screen.getByText('Maximum atteint : 10 livres par liste de souhaits.')).toBeTruthy();
    expect(addButton(10)).toBeTruthy();
  });

  it('livre devenu indisponible (400) : message clair, livre retiré de la sélection, historique rechargé', async () => {
    wishApi.createWishlist.mockRejectedValue(new ApiError({
      status: 400, code: 'VALIDATION_ERROR', message: 'Données invalides.',
      fields: { 'isbns.1': "Ce livre n'est plus disponible." },
    }));
    renderPage({ history: historyWith([BOOK, OTHER]) });
    await userEvent.click(await choose(BOOK.title));
    await userEvent.click(await choose(OTHER.title));
    const callsBefore = api.fetchRecommendationHistory.mock.calls.length;
    await userEvent.click(addButton(2));

    expect((await screen.findByRole('alert')).textContent).toContain('ont été retirés de votre sélection');
    // OTHER (position 1 dans l'envoi) est décoché ; BOOK reste choisi.
    expect(addButton(1)).toBeTruthy();
    expect((await choose(BOOK.title)).checked).toBe(true);
    expect(api.fetchRecommendationHistory.mock.calls.length).toBeGreaterThan(callsBefore);
  });

  it('limite de 5 listes par 24 h (429) : indique quand réessayer et garde la sélection', async () => {
    const next = '2026-12-23T09:00:00Z';
    wishApi.createWishlist.mockRejectedValue(new ApiError({
      status: 429, code: 'QUOTA_EXCEEDED', message: 'Limite atteinte.', nextAvailableAt: next,
    }));
    renderPage({ history: historyWith([BOOK]) });
    await userEvent.click(await choose(BOOK.title));
    await userEvent.click(addButton(1));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('5 listes de souhaits sur 24 heures');
    expect(alert.textContent).toContain(formatDateTime(next));
    expect(addButton(1).disabled).toBe(false);
  });

  it("la sélection reste dans la page : rien n'est écrit dans le stockage du navigateur", async () => {
    renderPage({ history: historyWith([BOOK]) });
    await userEvent.click(await choose(BOOK.title));
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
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

describe('Dates de l\'historique', () => {
  // « Maintenant » fixé : mercredi 16 décembre 2026, 10 h (heure locale).
  const now = new Date(2026, 11, 16, 10, 0);
  const local = (...parts) => new Date(...parts).toISOString();

  it('écrit « Aujourd\'hui », « Hier », puis le jour en toutes lettres', () => {
    expect(formatDayLabel(local(2026, 11, 16, 0, 5), now)).toBe("Aujourd'hui");
    expect(formatDayLabel(local(2026, 11, 15, 23, 55), now)).toBe('Hier');
    expect(formatDayLabel(local(2026, 11, 14, 12, 0), now)).toBe('Lundi 14 décembre');
    // Année affichée seulement si elle diffère de l'année en cours.
    expect(formatDayLabel(local(2025, 11, 14, 12, 0), now)).toBe('Dimanche 14 décembre 2025');
    expect(formatDayLabel('pas une date', now)).toBe('—');
  });

  it('écrit l\'heure à la française', () => {
    expect(formatTime(local(2026, 11, 16, 9, 5))).toBe('9 h 05');
    expect(formatTime(local(2026, 11, 16, 23, 40))).toBe('23 h 40');
  });
});
