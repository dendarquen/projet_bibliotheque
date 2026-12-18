// @vitest-environment jsdom
// Tests des listes de souhaits (demande du 2026-12-18).
//
// L'API est simulée (aucun backend). Côté client : seul un livre disponible
// peut être ajouté, l'ordre se règle, la validation n'envoie que les ISBN
// dans l'ordre choisi (une seule fois malgré un double clic), les refus du
// serveur (livre devenu indisponible, limite de 5 listes) sont expliqués sans
// perdre la liste, rien n'est stocké dans le navigateur, et quitter la page
// avec une liste non validée demande confirmation ; une liste actée montre le
// résultat de chaque livre. Côté bibliothécaire : file « À traiter » où seule
// la tête de file peut être actée, refus du serveur affiché, listes traitées
// avec leur ordre dans l'adresse, réservations annulables.

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/httpClient.js';
import { MyWishlistPage } from '../src/pages/MyWishlistPage.jsx';
import { ManageWishlistsPage } from '../src/pages/librarian/ManageWishlistsPage.jsx';
import { formatDateTime } from '../src/utils/dates.js';

vi.mock('../src/api/catalogApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchBooks: vi.fn(),
}));
vi.mock('../src/api/wishlistsApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  createWishlist: vi.fn(),
  fetchMyWishlists: vi.fn(),
  fetchAllWishlists: vi.fn(),
  processWishlist: vi.fn(),
  fetchReservations: vi.fn(),
  cancelReservation: vi.fn(),
  borrowReservation: vi.fn(),
}));

const catalog = await import('../src/api/catalogApi.js');
const api = await import('../src/api/wishlistsApi.js');

// Livres fictifs : ISBN « 97910999990NN » (format du jeu de démonstration).
const book = (n, extra = {}) => ({
  isbn: `97910999990${String(n).padStart(2, '0')}`,
  title: `Livre fictif ${n}`,
  category: 'Roman',
  authors: ['Autrice Fictive'],
  available: true,
  ...extra,
});
const pageOf = (items, extra = {}) => ({ items, page: 1, pageSize: 8, total: items.length, ...extra });
const emptyHistory = { items: [], page: 1, pageSize: 5, total: 0 };

function renderClientPage({ books = [book(1), book(2), book(3, { available: false })], history = emptyHistory } = {}) {
  catalog.fetchBooks.mockResolvedValue(pageOf(books));
  api.fetchMyWishlists.mockResolvedValue(history);
  return render(
    <MemoryRouter>
      <MyWishlistPage />
    </MemoryRouter>,
  );
}

const addButton = (title) => screen.findByRole('button', { name: `Ajouter « ${title} » à ma liste` });
const draftPanel = () => screen.getByRole('region', { name: /Ma liste en cours/ });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('Ma liste de souhaits (client)', () => {
  it("ne propose « Ajouter » que pour un livre disponible", async () => {
    renderClientPage();
    expect(await addButton('Livre fictif 1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Ajouter « Livre fictif 3 »/ })).toBeNull();
    expect(screen.getByText('Indisponible')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Valider ma liste' }).disabled).toBe(true);
  });

  it("valide les livres dans l'ordre choisi, puis affiche la confirmation, sans rien stocker dans le navigateur", async () => {
    api.createWishlist.mockResolvedValue({
      wishlist: { id: 'w1', createdAt: '2026-12-18T10:00:00Z', books: [book(2), book(1)] },
    });
    renderClientPage();
    await userEvent.click(await addButton('Livre fictif 1'));
    await userEvent.click(await addButton('Livre fictif 2'));
    expect(within(draftPanel()).getByRole('heading', { name: /2 sur 10/ })).toBeTruthy();
    expect(screen.getByText('« Livre fictif 2 » ajouté à votre liste (2 sur 10).')).toBeTruthy();
    // Le livre 2 passe devant le livre 1.
    await userEvent.click(screen.getByRole('button', { name: 'Monter « Livre fictif 2 »' }));
    await userEvent.click(screen.getByRole('button', { name: 'Valider ma liste' }));

    expect(api.createWishlist).toHaveBeenCalledWith([book(2).isbn, book(1).isbn]);
    expect(await screen.findByRole('heading', { name: 'Liste de souhaits enregistrée' })).toBeTruthy();
    expect(screen.getByText(new RegExp(`Enregistrée le ${formatDateTime('2026-12-18T10:00:00Z')}`))).toBeTruthy();
    // L'historique est relu pour montrer la nouvelle liste.
    expect(api.fetchMyWishlists).toHaveBeenCalledTimes(2);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('retire un livre de la liste en cours', async () => {
    renderClientPage();
    await userEvent.click(await addButton('Livre fictif 1'));
    expect(within(draftPanel()).getByText('Livre fictif 1')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Retirer « Livre fictif 1 » de ma liste' }));
    expect(within(draftPanel()).queryByText('Livre fictif 1')).toBeNull();
    expect(await addButton('Livre fictif 1')).toBeTruthy();
  });

  it('bloque les ajouts au-delà de 10 livres', async () => {
    renderClientPage({ books: Array.from({ length: 11 }, (_, index) => book(index + 1)) });
    for (let n = 1; n <= 10; n += 1) await userEvent.click(await addButton(`Livre fictif ${n}`));
    expect((await addButton('Livre fictif 11')).disabled).toBe(true);
    expect(screen.getByText('Votre liste est complète (10 livres).')).toBeTruthy();
  });

  it("n'envoie qu'une validation malgré un double clic", async () => {
    let resolve;
    api.createWishlist.mockReturnValue(new Promise((done) => { resolve = done; }));
    renderClientPage();
    await userEvent.click(await addButton('Livre fictif 1'));
    const button = screen.getByRole('button', { name: 'Valider ma liste' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(api.createWishlist).toHaveBeenCalledTimes(1);
    resolve({ wishlist: { id: 'w1', createdAt: '2026-12-18T10:00:00Z', books: [book(1)] } });
    expect(await screen.findByRole('heading', { name: 'Liste de souhaits enregistrée' })).toBeTruthy();
  });

  it('signale le livre devenu indisponible et garde la liste', async () => {
    api.createWishlist.mockRejectedValue(new ApiError({
      status: 400, code: 'VALIDATION_ERROR', message: 'x', fields: { 'isbns.1': "Ce livre n'est plus disponible." },
    }));
    renderClientPage();
    await userEvent.click(await addButton('Livre fictif 1'));
    await userEvent.click(await addButton('Livre fictif 2'));
    await userEvent.click(screen.getByRole('button', { name: 'Valider ma liste' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/ne sont plus disponibles/);
    const items = within(draftPanel()).getAllByRole('listitem');
    expect(within(items[1]).getByText("Ce livre n'est plus disponible.")).toBeTruthy();
    expect(within(items[0]).queryByText("Ce livre n'est plus disponible.")).toBeNull();
  });

  it("explique la limite de 5 listes avec l'heure de la prochaine validation", async () => {
    const next = '2026-12-19T09:15:00Z';
    api.createWishlist.mockRejectedValue(new ApiError({
      status: 429, code: 'QUOTA_EXCEEDED', message: 'x', nextAvailableAt: next,
    }));
    renderClientPage();
    await userEvent.click(await addButton('Livre fictif 1'));
    await userEvent.click(screen.getByRole('button', { name: 'Valider ma liste' }));
    expect((await screen.findByRole('alert')).textContent).toContain(formatDateTime(next));
    expect(within(draftPanel()).getByText('Livre fictif 1')).toBeTruthy();
  });

  it('affiche un titre hostile comme du texte, jamais comme du HTML', async () => {
    const hostile = '<img src=x onerror=alert(1)>';
    const { container } = renderClientPage({ books: [book(1, { title: hostile })] });
    await userEvent.click(await addButton(hostile));
    expect(within(draftPanel()).getByText(hostile)).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
  });

  it('demande confirmation avant de quitter la page avec une liste non validée', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderClientPage();
    await userEvent.click(await addButton('Livre fictif 1'));
    await userEvent.click(screen.getAllByRole('link', { name: 'Livre fictif 2' })[0]);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('présente les listes enregistrées, la plus récente ouverte, dans l\'ordre du client', async () => {
    const history = {
      items: [
        { id: 'w2', createdAt: '2026-12-18T10:00:00Z', books: [book(2), book(1, { available: false })] },
        { id: 'w1', createdAt: '2026-12-17T08:00:00Z', books: [book(3)] },
      ],
      page: 1, pageSize: 5, total: 2,
    };
    const { container } = renderClientPage({ history });
    expect(await screen.findByText(formatDateTime('2026-12-18T10:00:00Z'))).toBeTruthy();
    const entries = container.querySelectorAll('.wish-history details');
    expect(entries).toHaveLength(2);
    expect(entries[0].open).toBe(true);
    expect(entries[1].open).toBe(false);
    const titles = within(entries[0]).getAllByRole('link').map((link) => link.textContent);
    expect(titles).toEqual(['Livre fictif 2', 'Livre fictif 1']);
  });
});

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
}

function renderLibrarianPage(url = '/gestion/souhaits') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/gestion/souhaits" element={<><ManageWishlistsPage /><LocationProbe /></>} />
      </Routes>
    </MemoryRouter>,
  );
}

const ALICE = { id: '22222222-2222-4222-8222-222222222222', lastName: 'Fictive', firstName: 'Alice' };
const BRUNO = { id: '22222222-2222-4222-8222-222222222223', lastName: 'Imaginaire', firstName: 'Bruno' };
const pending = (id, client, isNext, books = [book(1), book(2, { available: false })]) => ({
  id, createdAt: '2026-12-18T10:00:00Z', processedAt: null, client, isNext,
  books: books.map((item) => ({ ...item, outcome: null, reservation: null })),
});
const listPage = (items, extra = {}) => ({ items, page: 1, pageSize: 10, total: items.length, ...extra });

describe("Ma liste de souhaits : résultat d'une liste actée (client)", () => {
  it('indique pour chaque livre « réservé pour vous » ou « non disponible »', async () => {
    const history = {
      items: [{
        id: 'w1', createdAt: '2026-12-17T08:00:00Z', processedAt: '2026-12-18T09:00:00Z',
        books: [
          { ...book(1), outcome: 'reserved', reservation: { id: 'r1', copyNumber: 2, expiresAt: '2026-12-25T09:00:00Z', status: 'active' } },
          { ...book(2), outcome: 'not_honored', reservation: null },
        ],
      }],
      page: 1, pageSize: 5, total: 1,
    };
    renderClientPage({ history });
    expect(await screen.findByText(`Traitée le ${formatDateTime('2026-12-18T09:00:00Z')}`)).toBeTruthy();
    expect(screen.getByText(/Réservé pour vous — exemplaire n° 2, jusqu'au/)).toBeTruthy();
    expect(screen.getByText('Non disponible lors du traitement')).toBeTruthy();
  });
});

describe('Listes de souhaits (bibliothécaire)', () => {
  it("« À traiter » : file de la plus ancienne à la plus récente, seule la tête peut être actée", async () => {
    api.fetchAllWishlists.mockResolvedValue(listPage([pending('w1', ALICE, true), pending('w2', BRUNO, false)]));
    renderLibrarianPage();
    expect(await screen.findAllByRole('button', { name: 'Acter cette liste' })).toHaveLength(1);
    expect(api.fetchAllWishlists).toHaveBeenCalledWith({ status: 'pending', order: 'oldest', page: 1 }, expect.anything());
    const [first] = screen.getAllByRole('article');
    expect(within(first).getByRole('button', { name: 'Acter cette liste' })).toBeTruthy();
    expect(within(first).getByRole('link', { name: 'Alice Fictive' }).getAttribute('href')).toBe(`/gestion/clients/${ALICE.id}`);
  });

  it('acte la tête de file, annonce le résultat et relit la file', async () => {
    api.fetchAllWishlists.mockResolvedValue(listPage([pending('w1', ALICE, true)]));
    api.processWishlist.mockResolvedValue({
      wishlist: {
        ...pending('w1', ALICE, false), processedAt: '2026-12-18T11:00:00Z',
        books: [
          { ...book(1), outcome: 'reserved', reservation: { id: 'r1', copyNumber: 1, expiresAt: '2026-12-25T11:00:00Z', status: 'active' } },
          { ...book(2), outcome: 'not_honored', reservation: null },
        ],
      },
    });
    renderLibrarianPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Acter cette liste' }));
    expect(api.processWishlist).toHaveBeenCalledWith('w1');
    expect(await screen.findByText('Liste de Alice Fictive actée : 1 livre réservé, 1 non honoré.')).toBeTruthy();
    expect(api.fetchAllWishlists).toHaveBeenCalledTimes(2);
  });

  it("affiche le refus du serveur (liste prise hors de son tour) et relit la file", async () => {
    api.fetchAllWishlists.mockResolvedValue(listPage([pending('w1', ALICE, true)]));
    api.processWishlist.mockRejectedValue(new ApiError({
      status: 409, code: 'CONFLICT', message: "Une liste plus ancienne attend d'être actée.",
    }));
    renderLibrarianPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Acter cette liste' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/plus ancienne attend/);
    expect(api.fetchAllWishlists).toHaveBeenCalledTimes(2);
  });

  it("« Traitées » : résultat par livre, ordre gardé dans l'adresse", async () => {
    api.fetchAllWishlists.mockResolvedValue(listPage([{
      ...pending('w1', ALICE, false), processedAt: '2026-12-18T11:00:00Z',
      books: [
        { ...book(1), outcome: 'reserved', reservation: { id: 'r1', copyNumber: 1, expiresAt: '2026-12-25T11:00:00Z', status: 'borrowed' } },
        { ...book(2), outcome: 'not_honored', reservation: null },
      ],
    }]));
    renderLibrarianPage('/gestion/souhaits?onglet=traitees');
    expect(await screen.findByText(/Réservé \(exemplaire n° 1\) — emprunté/)).toBeTruthy();
    expect(screen.getByText("Non honoré (plus d'exemplaire libre)")).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Acter cette liste' })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('Ordre'), 'anciennes');
    expect(api.fetchAllWishlists).toHaveBeenLastCalledWith({ status: 'processed', order: 'oldest', page: 1 }, expect.anything());
    expect(screen.getByTestId('location').textContent).toBe('/gestion/souhaits?onglet=traitees&ordre=anciennes');
  });

  const reservationsPage = () => ({
    items: [{
      id: 'r1', reservedAt: '2026-12-18T11:00:00Z', expiresAt: '2026-12-25T11:00:00Z', isbn: book(1).isbn,
      title: 'Livre fictif 1', copyNumber: 1, client: ALICE,
    }],
    page: 1, pageSize: 20, total: 1,
  });

  it('« Réservations en cours » : annule après confirmation', async () => {
    api.fetchReservations.mockResolvedValue(reservationsPage());
    api.cancelReservation.mockResolvedValue(null);
    renderLibrarianPage('/gestion/souhaits?onglet=reservations');
    expect(await screen.findByText('n° 1')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Annuler la réservation : « Livre fictif 1 » pour Alice Fictive' }));
    expect(api.cancelReservation).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: "Confirmer l'annulation" }));
    expect(api.cancelReservation).toHaveBeenCalledWith('r1');
    expect(await screen.findByText('Réservation de « Livre fictif 1 » pour Alice Fictive annulée.')).toBeTruthy();
    expect(api.fetchReservations).toHaveBeenCalledTimes(2);
  });

  it('« Réservations en cours » : marque comme emprunté après confirmation, sans aucune donnée envoyée', async () => {
    api.fetchReservations.mockResolvedValue(reservationsPage());
    api.borrowReservation.mockResolvedValue({
      loanId: 'l1', number: 'EMP-00000042', client: ALICE, isbn: book(1).isbn, title: 'Livre fictif 1',
      copyId: 'c1', copyNumber: 1, loanDate: '2026-12-18', returnDate: null,
    });
    renderLibrarianPage('/gestion/souhaits?onglet=reservations');
    await userEvent.click(await screen.findByRole('button', { name: 'Marquer comme emprunté : « Livre fictif 1 » pour Alice Fictive' }));
    expect(api.borrowReservation).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: "Confirmer l'emprunt" }));
    expect(api.borrowReservation).toHaveBeenCalledWith('r1');
    expect(await screen.findByText('Emprunt EMP-00000042 enregistré : « Livre fictif 1 », exemplaire n° 1, pour Alice Fictive.'))
      .toBeTruthy();
    expect(api.fetchReservations).toHaveBeenCalledTimes(2);
  });

  it('« Réservations en cours » : affiche le refus du serveur et relit la liste', async () => {
    api.fetchReservations.mockResolvedValue(reservationsPage());
    api.borrowReservation.mockRejectedValue(
      new ApiError({ status: 409, code: 'CONFLICT', message: "Cette réservation n'est plus en cours (déjà empruntée, annulée ou expirée)." }));
    renderLibrarianPage('/gestion/souhaits?onglet=reservations');
    await userEvent.click(await screen.findByRole('button', { name: /^Marquer comme emprunté/ }));
    await userEvent.click(screen.getByRole('button', { name: "Confirmer l'emprunt" }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/plus en cours/);
    expect(api.fetchReservations).toHaveBeenCalledTimes(2);
  });

  it("ignore un onglet, un ordre ou une page inconnus glissés dans l'adresse", async () => {
    api.fetchAllWishlists.mockResolvedValue(listPage([]));
    renderLibrarianPage('/gestion/souhaits?onglet=admin&ordre=date_heure;DROP&page=abc');
    expect(await screen.findByText('Aucune liste en attente.')).toBeTruthy();
    expect(api.fetchAllWishlists).toHaveBeenCalledWith({ status: 'pending', order: 'oldest', page: 1 }, expect.anything());
  });
});
