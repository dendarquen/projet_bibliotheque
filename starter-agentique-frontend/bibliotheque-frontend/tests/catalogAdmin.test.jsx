// @vitest-environment jsdom
// Tests des écrans du jalon 4 : détail public d'un livre et gestion du
// catalogue par le bibliothécaire (Testing Library).
//
// L'API est simulée (aucun backend ni donnée réelle) : on vérifie ce que
// l'écran envoie, et comment il affiche les réponses du contrat (erreurs par
// champ, 409, disponibilité, état « retiré »).

import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/httpClient.js';
import { BookDetailPage } from '../src/pages/BookDetailPage.jsx';
import { BookFormPage } from '../src/pages/librarian/BookFormPage.jsx';
import { ManageAuthorsPage } from '../src/pages/librarian/ManageAuthorsPage.jsx';
import { ManageBooksPage } from '../src/pages/librarian/ManageBooksPage.jsx';
import { ManageCategoriesPage } from '../src/pages/librarian/ManageCategoriesPage.jsx';

vi.mock('../src/api/catalogApi.js', () => ({
  fetchCategories: vi.fn(),
  fetchBooks: vi.fn(),
  fetchBook: vi.fn(),
  fetchAuthors: vi.fn(),
}));
vi.mock('../src/api/catalogAdminApi.js', () => ({
  createBook: vi.fn(),
  updateBook: vi.fn(),
  deleteBook: vi.fn(),
  fetchCopies: vi.fn(),
  createCopy: vi.fn(),
  updateCopy: vi.fn(),
  deleteCopy: vi.fn(),
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
  createAuthor: vi.fn(),
  updateAuthor: vi.fn(),
  deleteAuthor: vi.fn(),
}));
const catalog = await import('../src/api/catalogApi.js');
const admin = await import('../src/api/catalogAdminApi.js');

const ISBN = '9791099999011';
const MARTEL = { id: '11111111-1111-4111-8111-111111111111', firstName: 'Léonie', lastName: 'Martel' };
const BOOK = {
  isbn: ISBN,
  title: 'Les Jardins de brume',
  category: { id: 1, name: 'Roman' },
  authors: [MARTEL],
  available: true,
  availableCopies: 2,
  totalCopies: 3,
  summary: 'Une maison entourée de jardins.\nUn secret de famille.',
  retired: false,
};

const validationError = (fields) =>
  new ApiError({ status: 400, code: 'VALIDATION_ERROR', message: 'Données invalides.', fields });
const conflict = (message) => new ApiError({ status: 409, code: 'CONFLICT', message });

beforeEach(() => {
  catalog.fetchCategories.mockResolvedValue({ items: [{ id: 1, name: 'Roman' }, { id: 2, name: 'Policier' }] });
  admin.fetchCopies.mockResolvedValue({ items: [] });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderRoutes(url) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/catalogue/:isbn" element={<BookDetailPage />} />
        <Route path="/gestion/livres" element={<ManageBooksPage />} />
        <Route path="/gestion/livres/nouveau" element={<BookFormPage />} />
        <Route path="/gestion/livres/:isbn" element={<BookFormPage />} />
        <Route path="/gestion/auteurs" element={<ManageAuthorsPage />} />
        <Route path="/gestion/categories" element={<ManageCategoriesPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Détail public', () => {
  it('affiche auteurs, catégorie et disponibilité en texte', async () => {
    catalog.fetchBook.mockResolvedValue({ ...BOOK, retired: undefined });
    renderRoutes(`/catalogue/${ISBN}`);

    expect(await screen.findByRole('heading', { name: 'Les Jardins de brume' })).toBeTruthy();
    expect(screen.getByText('Léonie Martel')).toBeTruthy();
    expect(screen.getByText(/2 exemplaire\(s\) disponible\(s\) sur 3/)).toBeTruthy();
    expect(catalog.fetchBook).toHaveBeenCalledWith(ISBN, {}, expect.anything());
  });

  it('affiche le résumé sous son titre, retours à la ligne compris', async () => {
    catalog.fetchBook.mockResolvedValue(BOOK);
    renderRoutes(`/catalogue/${ISBN}`);

    const section = await screen.findByRole('region', { name: 'Résumé' });
    expect(within(section).getByText(/Une maison entourée de jardins\.\s+Un secret de famille\./).textContent).toBe(BOOK.summary);
  });

  // Sécurité (A03) : un résumé contenant du HTML est affiché comme du texte,
  // jamais interprété (aucune balise ni script ajouté à la page).
  it('affiche un résumé contenant du HTML tel quel, sans l’interpréter', async () => {
    const summary = '<img src=x onerror="alert(1)"><b>Gras</b>';
    catalog.fetchBook.mockResolvedValue({ ...BOOK, summary });
    const { container } = renderRoutes(`/catalogue/${ISBN}`);

    expect((await screen.findByText(summary)).textContent).toBe(summary);
    expect(container.querySelector('img, b')).toBeNull();
  });

  it("n'affiche pas de rubrique Résumé pour un livre sans résumé", async () => {
    catalog.fetchBook.mockResolvedValue({ ...BOOK, summary: null });
    renderRoutes(`/catalogue/${ISBN}`);

    await screen.findByRole('heading', { name: 'Les Jardins de brume' });
    expect(screen.queryByRole('region', { name: 'Résumé' })).toBeNull();
  });

  it('affiche un message clair pour un livre inexistant ou retiré (404)', async () => {
    catalog.fetchBook.mockRejectedValue(new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Livre introuvable.' }));
    renderRoutes('/catalogue/0000');
    expect((await screen.findByRole('alert')).textContent).toBe("Ce livre n'existe pas ou n'est plus au catalogue.");
  });
});

describe('Liste de gestion', () => {
  it('inclut les livres retirés et les signale en texte', async () => {
    catalog.fetchBooks.mockResolvedValue({
      items: [
        { isbn: ISBN, title: 'Les Jardins de brume', category: 'Roman', authors: [], available: true, retired: false },
        { isbn: '9791099999196', title: 'Atlas des vents anciens', category: 'Histoire', authors: [], available: false, retired: true },
      ],
      page: 1,
      pageSize: 10,
      total: 2,
    });
    renderRoutes('/gestion/livres');

    const rows = await screen.findAllByRole('row');
    expect(within(rows[2]).getByText('Retiré')).toBeTruthy();
    expect(within(rows[1]).getByText('En service')).toBeTruthy();
    expect(catalog.fetchBooks).toHaveBeenCalledWith(expect.objectContaining({ includeRetired: true }), expect.anything());
  });
});

describe('Création d’un livre', () => {
  it('affiche chaque erreur de validation sous son champ, marqué invalide', async () => {
    admin.createBook.mockRejectedValue(validationError({ isbn: 'ISBN invalide.', categoryId: 'Catégorie invalide.' }));
    const user = userEvent.setup();
    renderRoutes('/gestion/livres/nouveau');

    await user.type(await screen.findByLabelText(/ISBN/), '978-0-306-40615-8');
    await user.type(screen.getByLabelText('Titre'), 'Livre fictif');
    await user.click(screen.getByRole('button', { name: 'Créer le livre' }));

    const isbnField = await screen.findByLabelText(/ISBN/);
    expect(isbnField.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(isbnField.getAttribute('aria-describedby')).textContent).toBe('ISBN invalide.');
    expect(screen.getByLabelText('Catégorie').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Titre').getAttribute('aria-invalid')).toBeNull();
  });

  it('envoie ISBN, titre, catégorie et auteurs choisis, puis ouvre la fiche du livre', async () => {
    catalog.fetchAuthors.mockResolvedValue({ items: [MARTEL], page: 1, pageSize: 10, total: 1 });
    admin.createBook.mockResolvedValue(BOOK);
    catalog.fetchBook.mockResolvedValue(BOOK);
    const user = userEvent.setup();
    renderRoutes('/gestion/livres/nouveau');

    await user.type(await screen.findByLabelText(/ISBN/), ISBN);
    await user.type(screen.getByLabelText('Titre'), 'Les Jardins de brume');
    await user.selectOptions(screen.getByLabelText('Catégorie'), '1');
    await user.type(screen.getByLabelText('Rechercher un auteur'), 'martel{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Ajouter Léonie Martel' }));
    await user.type(screen.getByLabelText('Résumé (facultatif)'), 'Un résumé fictif.');
    await user.click(screen.getByRole('button', { name: 'Créer le livre' }));

    expect(admin.createBook).toHaveBeenCalledWith({
      isbn: ISBN,
      title: 'Les Jardins de brume',
      categoryId: 1,
      authorIds: [MARTEL.id],
      summary: 'Un résumé fictif.',
    });
    expect(await screen.findByRole('heading', { name: 'Modifier « Les Jardins de brume »' })).toBeTruthy();
  });
});

describe('Modification d’un livre', () => {
  it('retire le livre du catalogue via la case à cocher', async () => {
    catalog.fetchBook.mockResolvedValue(BOOK);
    admin.updateBook.mockResolvedValue({ ...BOOK, retired: true });
    const user = userEvent.setup();
    renderRoutes(`/gestion/livres/${ISBN}`);

    await user.click(await screen.findByLabelText(/Retiré du catalogue/));
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(admin.updateBook).toHaveBeenCalledWith(ISBN, {
      title: 'Les Jardins de brume',
      categoryId: 1,
      authorIds: [MARTEL.id],
      summary: BOOK.summary,
      retired: true,
    });
    expect(await screen.findByText('Modifications enregistrées.')).toBeTruthy();
  });

  it('préremplit le résumé, le modifie et affiche son erreur sous le champ', async () => {
    catalog.fetchBook.mockResolvedValue(BOOK);
    admin.updateBook.mockRejectedValueOnce(validationError({ summary: '1000 caractères au maximum.' }));
    const user = userEvent.setup();
    renderRoutes(`/gestion/livres/${ISBN}`);

    const field = await screen.findByLabelText('Résumé (facultatif)');
    expect(field.value).toBe(BOOK.summary);
    expect(field.getAttribute('maxlength')).toBe('1000');
    await user.clear(field);
    await user.type(field, 'Nouveau résumé.');
    await user.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));

    expect(admin.updateBook).toHaveBeenCalledWith(ISBN, expect.objectContaining({ summary: 'Nouveau résumé.' }));
    expect((await screen.findByText('1000 caractères au maximum.')).id).toBe('book-summary-error');
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

  it('explique le refus de suppression (409) sans quitter la fiche', async () => {
    catalog.fetchBook.mockResolvedValue(BOOK);
    admin.deleteBook.mockRejectedValue(conflict('Ce livre a déjà été emprunté ou suggéré : il ne peut pas être supprimé. Retirez-le du catalogue.'));
    const user = userEvent.setup();
    renderRoutes(`/gestion/livres/${ISBN}`);

    await user.click(await screen.findByRole('button', { name: 'Supprimer le livre' }));
    // Premier clic : rien n'est supprimé, une confirmation est demandée.
    expect(admin.deleteBook).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Confirmer la suppression définitive' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/ne peut pas être supprimé/);
    expect(screen.getByRole('heading', { name: 'Modifier « Les Jardins de brume »' })).toBeTruthy();
  });

  it('gère les exemplaires : liste, numéro suivant proposé, doublon refusé', async () => {
    catalog.fetchBook.mockResolvedValue(BOOK);
    admin.fetchCopies.mockResolvedValue({
      items: [{ id: 'c1', copyNumber: 1, publisher: 'Éditions Fictives', available: false }],
    });
    admin.createCopy.mockRejectedValue(conflict("Ce numéro d'exemplaire existe déjà pour ce livre."));
    const user = userEvent.setup();
    renderRoutes(`/gestion/livres/${ISBN}`);

    expect(await screen.findByText('Éditions Fictives')).toBeTruthy();
    expect(screen.getByText('Indisponible')).toBeTruthy();
    const numberField = screen.getByLabelText("Numéro d'exemplaire");
    expect(numberField.value).toBe('2');

    await user.type(screen.getByLabelText("Maison d'édition"), 'Autre Maison');
    await user.click(screen.getByRole('button', { name: "Ajouter l'exemplaire" }));

    expect(admin.createCopy).toHaveBeenCalledWith(ISBN, { copyNumber: 2, publisher: 'Autre Maison' });
    expect((await screen.findByRole('alert')).textContent).toBe("Ce numéro d'exemplaire existe déjà pour ce livre.");
  });

  it("n'offre pas l'ajout d'exemplaire pour un livre retiré", async () => {
    catalog.fetchBook.mockResolvedValue({ ...BOOK, retired: true });
    renderRoutes(`/gestion/livres/${ISBN}`);
    expect(await screen.findByText(/remettez-le en service pour ajouter un exemplaire/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: "Ajouter l'exemplaire" })).toBeNull();
  });
});

describe('Auteurs et catégories', () => {
  it("affiche le refus de supprimer un auteur lié à des livres", async () => {
    catalog.fetchAuthors.mockResolvedValue({ items: [MARTEL], page: 1, pageSize: 10, total: 1 });
    admin.deleteAuthor.mockRejectedValue(conflict("Cet auteur est lié à des livres : retirez-le d'abord de ces livres."));
    const user = userEvent.setup();
    renderRoutes('/gestion/auteurs');

    await user.click(await screen.findByRole('button', { name: 'Supprimer Léonie Martel' }));
    await user.click(screen.getByRole('button', { name: 'Confirmer la suppression' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/lié à des livres/);
  });

  it('après une recherche, « Afficher tous les auteurs » réaffiche la liste complète', async () => {
    const WU = { id: 'b2', firstName: 'Ana', lastName: 'Wu' };
    catalog.fetchAuthors.mockImplementation(async ({ q }) => {
      const items = q ? [MARTEL] : [MARTEL, WU];
      return { items, page: 1, pageSize: 20, total: items.length };
    });
    const user = userEvent.setup();
    renderRoutes('/gestion/auteurs');
    await screen.findByText('Ana Wu');
    // Liste complète : pas de bouton (rien à réinitialiser).
    expect(screen.queryByRole('button', { name: 'Afficher tous les auteurs' })).toBeNull();

    const search = screen.getByLabelText('Nom ou prénom');
    await user.type(search, 'martel{Enter}');
    expect(catalog.fetchAuthors).toHaveBeenLastCalledWith({ q: 'martel', page: 1 }, expect.anything());
    await vi.waitFor(() => expect(screen.queryByText('Ana Wu')).toBeNull());

    await user.click(screen.getByRole('button', { name: 'Afficher tous les auteurs' }));
    expect(catalog.fetchAuthors).toHaveBeenLastCalledWith({ q: '', page: 1 }, expect.anything());
    expect(await screen.findByText('Ana Wu')).toBeTruthy();
    expect(search.value).toBe('');
    // Le bouton disparaît et le focus revient dans le champ de recherche.
    expect(screen.queryByRole('button', { name: 'Afficher tous les auteurs' })).toBeNull();
    expect(document.activeElement).toBe(search);
  });

  it('ne propose pas « Afficher tous les auteurs » pour une recherche faite d\'espaces', async () => {
    catalog.fetchAuthors.mockResolvedValue({ items: [MARTEL], page: 1, pageSize: 20, total: 1 });
    const user = userEvent.setup();
    renderRoutes('/gestion/auteurs');
    await screen.findByText('Léonie Martel');
    await user.type(screen.getByLabelText('Nom ou prénom'), '   {Enter}');
    expect(screen.queryByRole('button', { name: 'Afficher tous les auteurs' })).toBeNull();
  });

  it('crée une catégorie puis recharge la liste ; un doublon est signalé', async () => {
    admin.createCategory.mockResolvedValueOnce({ id: 3, name: 'Poésie' }).mockRejectedValueOnce(conflict('Une catégorie porte déjà ce nom.'));
    const user = userEvent.setup();
    renderRoutes('/gestion/categories');

    await user.type(await screen.findByLabelText('Nouvelle catégorie'), 'Poésie');
    await user.click(screen.getByRole('button', { name: 'Ajouter la catégorie' }));
    expect(admin.createCategory).toHaveBeenCalledWith({ name: 'Poésie' });
    expect(catalog.fetchCategories).toHaveBeenCalledTimes(2);
    // Après succès, le champ est vidé (formulaire recréé).
    expect(screen.getByLabelText('Nouvelle catégorie').value).toBe('');

    await user.type(screen.getByLabelText('Nouvelle catégorie'), 'roman');
    await user.click(screen.getByRole('button', { name: 'Ajouter la catégorie' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Une catégorie porte déjà ce nom.');
  });
});
