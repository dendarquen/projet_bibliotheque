// @vitest-environment jsdom
// Tests des écrans du jalon 5 : clients, emprunts, retours, espace client.
//
// L'API est simulée (aucun backend ni donnée réelle, numéros nationaux
// fictifs au mois 13) : on vérifie ce que les écrans envoient et comment ils
// affichent les réponses du contrat (mot de passe provisoire, numéro masqué,
// erreurs par champ, 409).

import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/httpClient.js';
import { ClientHomePage } from '../src/pages/ClientHomePage.jsx';
import { ClientFormPage } from '../src/pages/librarian/ClientFormPage.jsx';
import { ManageClientsPage } from '../src/pages/librarian/ManageClientsPage.jsx';
import { ManageLoansPage } from '../src/pages/librarian/ManageLoansPage.jsx';
import { NewLoanPage } from '../src/pages/librarian/NewLoanPage.jsx';
import { LibrarianHomePage } from '../src/pages/librarian/LibrarianHomePage.jsx';
import { formatDate, todayIso } from '../src/utils/dates.js';

vi.mock('../src/api/clientsApi.js', () => ({
  fetchClients: vi.fn(),
  fetchClient: vi.fn(),
  createClient: vi.fn(),
  updateClient: vi.fn(),
  resetClientPassword: vi.fn(),
}));
vi.mock('../src/api/loansApi.js', () => ({
  fetchLoans: vi.fn(),
  createLoan: vi.fn(),
  returnLoanLine: vi.fn(),
  fetchMyLoans: vi.fn(),
}));
vi.mock('../src/api/catalogApi.js', () => ({ fetchBooks: vi.fn() }));
vi.mock('../src/api/catalogAdminApi.js', () => ({ fetchCopies: vi.fn() }));
vi.mock('../src/auth/AuthContext.jsx', () => ({ useAuth: () => ({ user: { firstName: 'Alice', role: 'client' } }) }));

const clientsApi = await import('../src/api/clientsApi.js');
const loansApi = await import('../src/api/loansApi.js');
const catalogApi = await import('../src/api/catalogApi.js');
const adminApi = await import('../src/api/catalogAdminApi.js');

const CLIENT_ID = '22222222-2222-4222-8222-222222222222';
const ALICE = {
  id: CLIENT_ID, lastName: 'Fictive', firstName: 'Alice', street: 'Rue des Tilleuls', number: '12',
  postalCode: '1000', city: 'Bruxelles', email: 'alice.fictive@example.test',
  maskedNationalNumber: '••••••••-105', createdAt: '2026-12-01T10:00:00.000Z',
};
const OPEN_LINE = {
  loanId: '33333333-3333-4333-8333-333333333333', number: 'EMP-000009',
  client: { id: CLIENT_ID, lastName: 'Fictive', firstName: 'Alice' },
  isbn: '9791099999016', title: 'Les Jardins de brume',
  copyId: '44444444-4444-4444-8444-444444444444', copyNumber: 2, loanDate: '2026-12-10', returnDate: null,
};
const emptyPage = { items: [], page: 1, pageSize: 20, total: 0 };
const conflict = (message) => new ApiError({ status: 409, code: 'CONFLICT', message });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderAt(url) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/mon-espace" element={<ClientHomePage />} />
        <Route path="/gestion/clients" element={<ManageClientsPage />} />
        <Route path="/gestion/clients/nouveau" element={<ClientFormPage />} />
        <Route path="/gestion/clients/:id" element={<ClientFormPage />} />
        <Route path="/gestion/emprunts" element={<ManageLoansPage />} />
        <Route path="/gestion/emprunts/nouveau" element={<NewLoanPage />} />
        <Route path="/gestion" element={<LibrarianHomePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

// Liste des clients avec l'adresse courante affichée (pour vérifier ce qui y entre).
function UrlProbe() {
  const location = useLocation();
  return <p data-testid="url">{location.pathname + location.search}</p>;
}

function renderClientsWithUrl(url) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/gestion/clients" element={<><ManageClientsPage /><UrlProbe /></>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function fillClientForm(user, overrides = {}) {
  const values = {
    Nom: 'Nouveau', Prénom: 'Félix', Rue: 'Rue des Essais', Numéro: '7A', 'Code postal': '1050', Commune: 'Ixelles',
    ...overrides,
  };
  for (const [label, value] of Object.entries(values)) {
    await user.type(screen.getByLabelText(label, { exact: true }), value);
  }
  await user.type(screen.getByLabelText(/Numéro de Registre National/), '99.13.20-020.95');
  await user.type(screen.getByLabelText(/Adresse e-mail/), 'felix.nouveau@example.test');
}

describe('Fiches clients', () => {
  it("n'affiche pas de numéro national dans la liste", async () => {
    clientsApi.fetchClients.mockResolvedValue({ items: [{ id: CLIENT_ID, lastName: 'Fictive', firstName: 'Alice', email: ALICE.email, city: 'Bruxelles' }], page: 1, pageSize: 20, total: 1 });
    renderAt('/gestion/clients');
    expect(await screen.findByRole('link', { name: 'Fictive Alice' })).toBeTruthy();
    expect(screen.queryByText(/national/i, { selector: 'th' })).toBeNull();
    // Une seule page : pas de pagination inutile.
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull();
  });

  it('cherche pendant la frappe ; sans résultat, propose de tout afficher ou d’inscrire', async () => {
    clientsApi.fetchClients.mockImplementation(async ({ q }) =>
      q ? emptyPage : { items: [{ id: CLIENT_ID, lastName: 'Fictive', firstName: 'Alice', email: ALICE.email, city: 'Bruxelles' }], page: 1, pageSize: 20, total: 1 });
    const user = userEvent.setup();
    renderAt('/gestion/clients');
    await screen.findByRole('link', { name: 'Fictive Alice' });

    await user.type(screen.getByLabelText(/Nom, e-mail ou numéro de Registre National complet/), 'zorro');
    expect(await screen.findByText('Aucun client ne correspond à « zorro ».')).toBeTruthy();
    // En haut de page et dans le message : l'action reste sous les yeux.
    expect(screen.getAllByRole('link', { name: 'Inscrire un client' }).length).toBe(2);
    await user.click(screen.getByRole('button', { name: 'Afficher tous les clients' }));
    expect(await screen.findByRole('link', { name: 'Fictive Alice' })).toBeTruthy();
    expect(screen.getByLabelText(/Nom, e-mail ou numéro de Registre National complet/).value).toBe('');
  });

  it('garde un numéro de Registre National cherché hors de l’adresse ; un nom y reste', async () => {
    clientsApi.fetchClients.mockResolvedValue(emptyPage);
    const user = userEvent.setup();
    const NUMBER = '99.13.20-020.95';
    renderClientsWithUrl('/gestion/clients');
    const field = await screen.findByLabelText(/Nom, e-mail ou numéro de Registre National complet/);

    await user.type(field, `${NUMBER}{Enter}`);
    // La recherche part bien à l'API…
    await vi.waitFor(() => expect(clientsApi.fetchClients).toHaveBeenLastCalledWith({ q: NUMBER, page: 1 }, expect.anything()));
    expect(await screen.findByText(`Aucun client ne correspond à « ${NUMBER} ».`)).toBeTruthy();
    // … mais ni le numéro ni un fragment n'apparaît dans l'adresse.
    expect(screen.getByTestId('url').textContent).toBe('/gestion/clients');

    await user.clear(field);
    await user.type(field, 'zorro{Enter}');
    await vi.waitFor(() => expect(screen.getByTestId('url').textContent).toBe('/gestion/clients?q=zorro'));
  });

  it('nettoie une adresse reçue avec un numéro (ancien favori) et garde la recherche', async () => {
    clientsApi.fetchClients.mockResolvedValue(emptyPage);
    renderClientsWithUrl('/gestion/clients?q=99132002095&page=2');
    await vi.waitFor(() => expect(screen.getByTestId('url').textContent).toBe('/gestion/clients'));
    expect(screen.getByLabelText(/Nom, e-mail ou numéro de Registre National complet/).value).toBe('99132002095');
    expect(clientsApi.fetchClients).toHaveBeenLastCalledWith({ q: '99132002095', page: 1 }, expect.anything());
  });

  it('inscrit un client et montre une seule fois le mot de passe provisoire', async () => {
    clientsApi.createClient.mockResolvedValue({ client: { ...ALICE, firstName: 'Félix', lastName: 'Nouveau', email: 'felix.nouveau@example.test' }, temporaryPassword: 'MotDePasseProvisoireFictif', temporaryPasswordExpiresAt: '2026-12-28T10:00:00.000Z' });
    const user = userEvent.setup();
    renderAt('/gestion/clients/nouveau');

    await fillClientForm(user);
    await user.click(screen.getByRole('button', { name: 'Inscrire le client' }));

    expect(clientsApi.createClient).toHaveBeenCalledWith(expect.objectContaining({
      nationalNumber: '99.13.20-020.95', lastName: 'Nouveau', postalCode: '1050', email: 'felix.nouveau@example.test',
    }));
    expect(await screen.findByText('MotDePasseProvisoireFictif')).toBeTruthy();
    expect(screen.getByText(/ne sera plus jamais affiché/)).toBeTruthy();
    expect(screen.getByText(/Valable jusqu'au .*choisir son propre mot de passe/)).toBeTruthy();
    // Rien n'est gardé dans le navigateur.
    expect(localStorage.length + sessionStorage.length).toBe(0);

    // Encadré « Et ensuite ? » : focus sur la confirmation, suites proposées.
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Client inscrit' }));
    expect(screen.getByRole('link', { name: 'Prêter un livre à ce client' }).getAttribute('href'))
      .toBe(`/gestion/emprunts/nouveau?client=${CLIENT_ID}`);
    expect(screen.getByRole('link', { name: 'Ouvrir la fiche du client' }).getAttribute('href')).toBe(`/gestion/clients/${CLIENT_ID}`);
    expect(screen.getByRole('link', { name: 'Retour à la liste des clients' }).getAttribute('href')).toBe('/gestion/clients');

    // « Inscrire un autre client » : formulaire vierge, mot de passe effacé de l'écran.
    await user.click(screen.getByRole('button', { name: 'Inscrire un autre client' }));
    expect(screen.queryByText('MotDePasseProvisoireFictif')).toBeNull();
    expect(screen.getByLabelText('Nom', { exact: true }).value).toBe('');
  });

  it("affiche les erreurs de l'API sous chaque champ, numéro national compris", async () => {
    clientsApi.createClient.mockRejectedValue(new ApiError({
      status: 400, code: 'VALIDATION_ERROR', message: 'Données invalides.',
      fields: { nationalNumber: 'Numéro de Registre National invalide (11 chiffres, clé de contrôle incorrecte).', postalCode: 'Code postal belge à 4 chiffres attendu.' },
    }));
    const user = userEvent.setup();
    renderAt('/gestion/clients/nouveau');

    await fillClientForm(user);
    await user.click(screen.getByRole('button', { name: 'Inscrire le client' }));

    const nationalField = await screen.findByLabelText(/Numéro de Registre National/);
    expect(nationalField.getAttribute('aria-invalid')).toBe('true');
    // Premier champ refusé (dans l'ordre du formulaire) : le curseur y va.
    expect(document.activeElement).toBe(nationalField);
    expect(screen.getByLabelText('Code postal').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Commune').getAttribute('aria-invalid')).toBeNull();
  });

  it('montre la fiche en résumé, ses emprunts et « Prêter un livre à ce client », sans formulaire ouvert', async () => {
    clientsApi.fetchClient.mockResolvedValue(ALICE);
    loansApi.fetchLoans.mockResolvedValue(emptyPage);
    renderAt(`/gestion/clients/${CLIENT_ID}`);

    expect(await screen.findByRole('heading', { level: 1, name: 'Alice Fictive' })).toBeTruthy();
    expect(screen.getByText('Rue des Tilleuls 12, 1000 Bruxelles')).toBeTruthy();
    expect(screen.getByText('••••••••-105')).toBeTruthy();
    expect(screen.getByText(ALICE.email)).toBeTruthy();
    expect(screen.queryByLabelText('Nom', { exact: true })).toBeNull();
    expect(screen.getByRole('button', { name: 'Modifier les coordonnées' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByRole('link', { name: 'Prêter un livre à ce client' }).getAttribute('href'))
      .toBe(`/gestion/emprunts/nouveau?client=${CLIENT_ID}`);
    expect(screen.getByRole('heading', { name: 'Emprunts du client' })).toBeTruthy();
  });

  it('réinitialise le mot de passe après confirmation et montre le provisoire une seule fois (audit 7.4)', async () => {
    clientsApi.fetchClient.mockResolvedValue(ALICE);
    loansApi.fetchLoans.mockResolvedValue(emptyPage);
    clientsApi.resetClientPassword.mockResolvedValue({
      temporaryPassword: 'Provisoire-fictif-24-car', temporaryPasswordExpiresAt: '2026-12-28T10:00:00.000Z',
    });
    const user = userEvent.setup();
    renderAt(`/gestion/clients/${CLIENT_ID}`);

    await user.click(await screen.findByRole('button', { name: 'Réinitialiser le mot de passe' }));
    expect(clientsApi.resetClientPassword).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Confirmer la réinitialisation' }));
    expect(clientsApi.resetClientPassword).toHaveBeenCalledWith(CLIENT_ID);
    expect(await screen.findByRole('heading', { name: 'Mot de passe réinitialisé' })).toBeTruthy();
    expect(screen.getByText('Provisoire-fictif-24-car')).toBeTruthy();
    expect(screen.getByText(/Valable jusqu'au/).textContent).toMatch(/28/);
    await user.click(screen.getByRole('button', { name: "J'ai remis le mot de passe, masquer" }));
    expect(screen.queryByText('Provisoire-fictif-24-car')).toBeNull();
  });

  it('affiche le refus du serveur lors de la réinitialisation', async () => {
    clientsApi.fetchClient.mockResolvedValue(ALICE);
    loansApi.fetchLoans.mockResolvedValue(emptyPage);
    clientsApi.resetClientPassword.mockRejectedValue(new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Client introuvable.' }));
    const user = userEvent.setup();
    renderAt(`/gestion/clients/${CLIENT_ID}`);
    await user.click(await screen.findByRole('button', { name: 'Réinitialiser le mot de passe' }));
    await user.click(screen.getByRole('button', { name: 'Confirmer la réinitialisation' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Client introuvable/);
  });

  it('« Annuler » referme la modification sans rien envoyer et rend le focus au bouton', async () => {
    clientsApi.fetchClient.mockResolvedValue(ALICE);
    loansApi.fetchLoans.mockResolvedValue(emptyPage);
    const user = userEvent.setup();
    renderAt(`/gestion/clients/${CLIENT_ID}`);

    const toggle = await screen.findByRole('button', { name: 'Modifier les coordonnées' });
    await user.click(toggle);
    await user.clear(screen.getByLabelText('Commune'));
    await user.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByLabelText('Commune')).toBeNull();
    expect(clientsApi.updateClient).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(document.activeElement).toBe(toggle));
  });

  it("en modification, montre le numéro masqué et ne l'envoie pas si le champ reste vide", async () => {
    clientsApi.fetchClient.mockResolvedValue(ALICE);
    clientsApi.updateClient.mockResolvedValue(ALICE);
    loansApi.fetchLoans.mockResolvedValue(emptyPage);
    const user = userEvent.setup();
    renderAt(`/gestion/clients/${CLIENT_ID}`);

    await user.click(await screen.findByRole('button', { name: 'Modifier les coordonnées' }));
    const nationalField = await screen.findByLabelText(/Nouveau numéro de Registre National \(actuel : ••••••••-105/);
    expect(nationalField.value).toBe('');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    const sent = clientsApi.updateClient.mock.calls[0][1];
    expect(sent).not.toHaveProperty('nationalNumber');
    expect(sent).toMatchObject({ lastName: 'Fictive', email: ALICE.email });
    expect(await screen.findByText('Modifications enregistrées.')).toBeTruthy();
    // Enregistré : le formulaire se referme, la fiche résumée reste affichée.
    expect(screen.queryByLabelText('Commune')).toBeNull();
    expect(loansApi.fetchLoans).toHaveBeenCalledWith(expect.objectContaining({ clientId: CLIENT_ID }), expect.anything());
  });
});

describe('Emprunts', () => {
  it("enregistre un emprunt : client, livre, exemplaire disponible choisi, date du jour", async () => {
    clientsApi.fetchClients.mockResolvedValue({ items: [{ id: CLIENT_ID, lastName: 'Fictive', firstName: 'Alice', email: ALICE.email, city: 'Bruxelles' }], page: 1, pageSize: 10, total: 1 });
    catalogApi.fetchBooks.mockResolvedValue({ items: [{ isbn: OPEN_LINE.isbn, title: 'Les Jardins de brume', category: 'Roman', authors: [], available: true }], page: 1, pageSize: 10, total: 1 });
    adminApi.fetchCopies.mockResolvedValue({ items: [
      { id: 'c1', copyNumber: 1, publisher: 'Éditions Fictives', available: false },
      { id: OPEN_LINE.copyId, copyNumber: 2, publisher: 'Éditions Fictives', available: true },
    ] });
    loansApi.createLoan.mockResolvedValue(OPEN_LINE);
    const user = userEvent.setup();
    renderAt('/gestion/emprunts/nouveau');

    await user.type(screen.getByLabelText('Nom, e-mail ou numéro de Registre National du client'), 'alice{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Choisir Fictive Alice' }));
    await user.type(screen.getByLabelText('Titre ou auteur du livre'), 'brume{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Choisir Les Jardins de brume (disponible)' }));

    const copySelect = await screen.findByLabelText('Exemplaire');
    // Seules les copies disponibles sont proposées (plus « le premier disponible »).
    expect(within(copySelect).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Premier exemplaire disponible', 'n° 2 — Éditions Fictives',
    ]);
    await user.selectOptions(copySelect, OPEN_LINE.copyId);
    await user.click(screen.getByRole('button', { name: "Enregistrer l'emprunt" }));

    expect(loansApi.createLoan).toHaveBeenCalledWith({ isbn: OPEN_LINE.isbn, clientId: CLIENT_ID, loanDate: todayIso(), copyId: OPEN_LINE.copyId });
    expect(await screen.findByText(/Emprunt EMP-000009 : « Les Jardins de brume », exemplaire n° 2, pour Alice Fictive/)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Emprunt enregistré' }));
    expect(screen.getByRole('link', { name: 'Voir la fiche du client' }).getAttribute('href')).toBe(`/gestion/clients/${CLIENT_ID}`);
    expect(screen.getByRole('link', { name: 'Voir tous les emprunts' }).getAttribute('href')).toBe('/gestion/emprunts');

    // « Prêter un autre livre à ce client » : client gardé, livre à rechoisir.
    await user.click(screen.getByRole('button', { name: 'Prêter un autre livre à ce client' }));
    expect(screen.getByText(/Fictive Alice/)).toBeTruthy();
    expect(screen.getByLabelText('Titre ou auteur du livre').value).toBe('');
  });

  it("seul exemplaire réservé (liste de souhaits) : le prêt reste possible, le serveur prend la copie réservée du client", async () => {
    clientsApi.fetchClients.mockResolvedValue({ items: [{ id: CLIENT_ID, lastName: 'Fictive', firstName: 'Alice', email: ALICE.email, city: 'Bruxelles' }], page: 1, pageSize: 10, total: 1 });
    catalogApi.fetchBooks.mockResolvedValue({ items: [{ isbn: OPEN_LINE.isbn, title: 'Les Jardins de brume', category: 'Roman', authors: [], available: false }], page: 1, pageSize: 10, total: 1 });
    adminApi.fetchCopies.mockResolvedValue({ items: [
      { id: OPEN_LINE.copyId, copyNumber: 2, publisher: 'Éditions Fictives', available: false, reserved: true },
    ] });
    loansApi.createLoan.mockResolvedValue(OPEN_LINE);
    const user = userEvent.setup();
    renderAt('/gestion/emprunts/nouveau');

    await user.type(screen.getByLabelText('Nom, e-mail ou numéro de Registre National du client'), 'alice{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Choisir Fictive Alice' }));
    await user.type(screen.getByLabelText('Titre ou auteur du livre'), 'brume{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Choisir Les Jardins de brume (indisponible)' }));

    expect(await screen.findByText(/1 exemplaire réservé pour des listes de souhaits/)).toBeTruthy();
    // La copie réservée n'est pas proposée au choix : seul « premier disponible ».
    expect(within(screen.getByLabelText('Exemplaire')).getAllByRole('option')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: "Enregistrer l'emprunt" }));
    expect(loansApi.createLoan).toHaveBeenCalledWith({ isbn: OPEN_LINE.isbn, clientId: CLIENT_ID, loanDate: todayIso() });
  });

  it('reprend le client transmis dans l’adresse (depuis sa fiche) sans le rechercher', async () => {
    clientsApi.fetchClient.mockResolvedValue(ALICE);
    renderAt(`/gestion/emprunts/nouveau?client=${CLIENT_ID}`);

    expect(await screen.findByText(/Fictive Alice \(alice\.fictive@example\.test\)/)).toBeTruthy();
    expect(clientsApi.fetchClient).toHaveBeenCalledWith(CLIENT_ID, expect.anything());
    expect(screen.queryByLabelText('Nom, e-mail ou numéro de Registre National du client')).toBeNull();
    expect(screen.getByRole('button', { name: 'Changer de client' })).toBeTruthy();
  });

  it('signale un client de l’adresse introuvable et propose la recherche', async () => {
    clientsApi.fetchClient.mockRejectedValue(new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Introuvable.' }));
    renderAt(`/gestion/emprunts/nouveau?client=${CLIENT_ID}`);

    expect(await screen.findByText('Client introuvable : recherchez-le ci-dessous.')).toBeTruthy();
    expect(screen.getByLabelText('Nom, e-mail ou numéro de Registre National du client')).toBeTruthy();
  });

  it("affiche le refus de l'API quand l'exemplaire vient d'être emprunté (409)", async () => {
    clientsApi.fetchClients.mockResolvedValue({ items: [{ id: CLIENT_ID, lastName: 'Fictive', firstName: 'Alice', email: ALICE.email, city: 'Bruxelles' }], page: 1, pageSize: 10, total: 1 });
    catalogApi.fetchBooks.mockResolvedValue({ items: [{ isbn: OPEN_LINE.isbn, title: 'Les Jardins de brume', category: 'Roman', authors: [], available: true }], page: 1, pageSize: 10, total: 1 });
    adminApi.fetchCopies.mockResolvedValue({ items: [{ id: OPEN_LINE.copyId, copyNumber: 2, publisher: 'X', available: true }] });
    loansApi.createLoan.mockRejectedValue(conflict('Cet exemplaire est déjà emprunté.'));
    const user = userEvent.setup();
    renderAt('/gestion/emprunts/nouveau');

    await user.type(screen.getByLabelText('Nom, e-mail ou numéro de Registre National du client'), 'alice{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Choisir Fictive Alice' }));
    await user.type(screen.getByLabelText('Titre ou auteur du livre'), 'brume{Enter}');
    await user.click(await screen.findByRole('button', { name: /Choisir Les Jardins de brume/ }));
    await screen.findByLabelText('Exemplaire');
    await user.click(screen.getByRole('button', { name: "Enregistrer l'emprunt" }));

    expect((await screen.findByRole('alert')).textContent).toBe('Cet exemplaire est déjà emprunté.');
  });

  it('enregistre un retour et affiche une date refusée sous le champ', async () => {
    loansApi.fetchLoans.mockResolvedValue({ items: [OPEN_LINE], page: 1, pageSize: 20, total: 1 });
    loansApi.returnLoanLine
      .mockRejectedValueOnce(new ApiError({ status: 400, code: 'VALIDATION_ERROR', message: 'Données invalides.', fields: { returnDate: "La date de retour ne peut pas précéder la date d'emprunt." } }))
      .mockResolvedValueOnce({ ...OPEN_LINE, returnDate: todayIso() });
    const user = userEvent.setup();
    renderAt('/gestion/emprunts');

    const submit = await screen.findByRole('button', { name: 'Enregistrer le retour de « Les Jardins de brume »' });
    await user.click(submit);
    expect(await screen.findByText("La date de retour ne peut pas précéder la date d'emprunt.")).toBeTruthy();
    expect(screen.getByLabelText('Date de retour').getAttribute('aria-invalid')).toBe('true');

    await user.click(submit);
    expect(loansApi.returnLoanLine).toHaveBeenLastCalledWith(OPEN_LINE.loanId, OPEN_LINE.copyId, todayIso());
    expect(loansApi.fetchLoans).toHaveBeenCalledTimes(2); // liste rechargée après le retour
  });
});

describe('Formulaire d’emprunt : sortie', () => {
  it('« Annuler » ramène aux emprunts ; un livre choisi déclenche l’avertissement', async () => {
    catalogApi.fetchBooks.mockResolvedValue({ items: [{ isbn: OPEN_LINE.isbn, title: 'Les Jardins de brume', category: 'Roman', authors: [], available: true }], page: 1, pageSize: 10, total: 1 });
    adminApi.fetchCopies.mockResolvedValue({ items: [] });
    loansApi.fetchLoans.mockResolvedValue(emptyPage);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const user = userEvent.setup();
    renderAt('/gestion/emprunts/nouveau');

    expect(screen.getByRole('link', { name: 'Annuler' }).getAttribute('href')).toBe('/gestion/emprunts');
    await user.type(screen.getByLabelText('Titre ou auteur du livre'), 'brume{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Choisir Les Jardins de brume (disponible)' }));
    await user.click(screen.getByRole('link', { name: 'Annuler' }));
    expect(confirm).toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1, name: 'Enregistrer un emprunt' })).toBeTruthy();
    confirm.mockRestore();
  });
});

describe('Accueil Gestion', () => {
  it('propose les actions du comptoir et des rubriques décrites', () => {
    renderAt('/gestion');
    const quick = within(screen.getByRole('region', { name: 'Actions rapides' }));
    expect(quick.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Prêter un livre', '/gestion/emprunts/nouveau'],
      ['Enregistrer un retour', '/gestion/emprunts'],
      ['Inscrire un client', '/gestion/clients/nouveau'],
      ['Ajouter un livre', '/gestion/livres/nouveau'],
    ]);
    // Nom court pour la rubrique, phrase lue en description.
    const clients = screen.getByRole('link', { name: 'Clients' });
    expect(clients.getAttribute('href')).toBe('/gestion/clients');
    expect(document.getElementById(clients.getAttribute('aria-describedby')).textContent)
      .toBe('Rechercher, inscrire, consulter une fiche.');
  });
});

describe('Espace client', () => {
  it("liste ses emprunts sans jamais envoyer d'identifiant de client", async () => {
    loansApi.fetchMyLoans.mockResolvedValue({ items: [
      { id: OPEN_LINE.loanId, isbn: OPEN_LINE.isbn, copyNumber: 2, title: 'Les Jardins de brume', category: 'Roman', loanDate: '2026-12-10', returnDate: null },
    ], page: 1, pageSize: 20, total: 1 });
    renderAt('/mon-espace');

    expect(await screen.findByText('Les Jardins de brume')).toBeTruthy();
    expect(within(screen.getByRole('table')).getByText('En cours')).toBeTruthy();
    expect(screen.getByText(formatDate('2026-12-10'))).toBeTruthy();
    const [criteria] = loansApi.fetchMyLoans.mock.calls[0];
    expect(criteria).not.toHaveProperty('clientId');
  });
});

describe('Dates', () => {
  it("donne la date locale du jour, même peu après minuit (pas d'UTC)", () => {
    // 00:30 heure locale le 15 décembre : toISOString() donnerait le 14 à l'est d'UTC.
    expect(todayIso(new Date(2026, 11, 15, 0, 30))).toBe('2026-12-15');
    expect(formatDate(null)).toBe('—');
  });
});
