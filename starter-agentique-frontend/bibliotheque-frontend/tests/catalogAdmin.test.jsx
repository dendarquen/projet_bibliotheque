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
import { AuthorDetailPage } from '../src/pages/AuthorDetailPage.jsx';
import { BookDetailPage } from '../src/pages/BookDetailPage.jsx';
import { BookFormPage } from '../src/pages/librarian/BookFormPage.jsx';
import { ManageAuthorsPage } from '../src/pages/librarian/ManageAuthorsPage.jsx';
import { ManageBooksPage } from '../src/pages/librarian/ManageBooksPage.jsx';
import { ManageCategoriesPage } from '../src/pages/librarian/ManageCategoriesPage.jsx';

vi.mock('../src/api/catalogApi.js', () => ({
  fetchCategories: vi.fn(),
  fetchBooks: vi.fn(),
  fetchBook: vi.fn(),
  fetchAuthor: vi.fn(),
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
  // Liste déroulante des auteurs du formulaire d'un livre : vide par défaut.
  catalog.fetchAuthors.mockResolvedValue({ items: [], page: 1, pageSize: 100, total: 0 });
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
        <Route path="/catalogue/auteurs/:id" element={<AuthorDetailPage />} />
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

  it('sans résultat, propose « Afficher tous les livres » et « Ajouter un livre »', async () => {
    catalog.fetchBooks.mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 0 });
    const user = userEvent.setup();
    renderRoutes('/gestion/livres?q=introuvable');

    expect(await screen.findByText('Aucun livre ne correspond à « introuvable ».')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getAllByRole('link', { name: 'Ajouter un livre' }).length).toBe(2);
    await user.click(screen.getByRole('button', { name: 'Afficher tous les livres' }));
    expect(catalog.fetchBooks).toHaveBeenLastCalledWith(expect.objectContaining({ q: '' }), expect.anything());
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
    // Le curseur est placé sur le premier champ à corriger.
    expect(document.activeElement).toBe(isbnField);
  });

  it('marque les champs obligatoires d’un astérisque expliqué en tête du formulaire', async () => {
    renderRoutes('/gestion/livres/nouveau');
    const title = await screen.findByLabelText('Titre');
    expect(document.querySelector('label[for="book-title"]').className).toBe('required');
    expect(title.required).toBe(true);
    expect(document.querySelector('label[for="book-summary"]').className).toBe('');
    expect(screen.getByText("Les champs marqués d'un astérisque (*) sont obligatoires.")).toBeTruthy();
  });

  it('avertit avant de quitter avec une saisie non enregistrée, et reste si on refuse', async () => {
    catalog.fetchBooks.mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 0 });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const user = userEvent.setup();
    renderRoutes('/gestion/livres/nouveau');

    await user.type(await screen.findByLabelText('Titre'), 'Brouillon');
    // Fermer ou recharger l'onglet : avertissement du navigateur demandé.
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);

    await user.click(screen.getByRole('link', { name: 'Annuler' }));
    expect(confirm).toHaveBeenCalledWith('Des modifications ne sont pas enregistrées. Quitter cette page quand même ?');
    expect(screen.getByLabelText('Titre').value).toBe('Brouillon');

    confirm.mockReturnValue(true);
    await user.click(screen.getByRole('link', { name: 'Annuler' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Livres' })).toBeTruthy();
    confirm.mockRestore();
  });

  it('quitte sans avertissement quand rien n’a été saisi', async () => {
    catalog.fetchBooks.mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 0 });
    const confirm = vi.spyOn(window, 'confirm');
    const user = userEvent.setup();
    renderRoutes('/gestion/livres/nouveau');

    await user.click(await screen.findByRole('link', { name: 'Annuler' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Livres' })).toBeTruthy();
    expect(confirm).not.toHaveBeenCalled();
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
    confirm.mockRestore();
  });

  it('envoie ISBN, titre, catégorie et auteurs choisis, puis ouvre la fiche du livre', async () => {
    catalog.fetchAuthors.mockResolvedValue({ items: [MARTEL], page: 1, pageSize: 100, total: 1 });
    admin.createBook.mockResolvedValue(BOOK);
    catalog.fetchBook.mockResolvedValue(BOOK);
    const user = userEvent.setup();
    renderRoutes('/gestion/livres/nouveau');

    await user.type(await screen.findByLabelText(/ISBN/), ISBN);
    await user.type(screen.getByLabelText('Titre'), 'Les Jardins de brume');
    await user.selectOptions(screen.getByLabelText('Catégorie'), '1');
    await user.selectOptions(await screen.findByLabelText('Auteur existant'), 'Martel, Léonie');
    await user.click(screen.getByRole('button', { name: "Ajouter l'auteur" }));
    await user.type(screen.getByLabelText('Résumé (facultatif)'), 'Un résumé fictif.');
    const copyCount = screen.getByLabelText(/Nombre d'exemplaires disponibles/);
    expect(copyCount.value).toBe('1');
    await user.clear(copyCount);
    await user.type(copyCount, '3');
    await user.type(screen.getByLabelText("Maison d'édition des exemplaires"), 'Éditions Fictives');
    await user.click(screen.getByRole('button', { name: 'Créer le livre' }));

    expect(admin.createBook).toHaveBeenCalledWith({
      isbn: ISBN,
      title: 'Les Jardins de brume',
      categoryId: 1,
      authorIds: [MARTEL.id],
      summary: 'Un résumé fictif.',
      copyCount: 3,
      publisher: 'Éditions Fictives',
    });

    // On reste sur « Ajouter un livre » : confirmation (focus dessus) et formulaire vidé.
    const confirmation = await screen.findByRole('heading', { name: 'Livre ajouté' });
    expect(document.activeElement).toBe(confirmation);
    expect(screen.getByText('« Les Jardins de brume » a été ajouté au catalogue avec 3 exemplaire(s).')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Ajouter un livre' })).toBeTruthy();
    expect(screen.getByLabelText(/ISBN/).value).toBe('');
    expect(screen.getByLabelText('Titre').value).toBe('');
    expect(screen.getByLabelText('Catégorie').value).toBe('');
    expect(screen.getByLabelText('Résumé (facultatif)').value).toBe('');
    expect(screen.getByLabelText(/Nombre d'exemplaires disponibles/).value).toBe('1');
    expect(screen.getByLabelText("Maison d'édition des exemplaires").value).toBe('');
    expect(screen.getByText('Aucun auteur.')).toBeTruthy();
  });

  // Crée un livre minimal et renvoie l'utilisateur simulé, encadré affiché.
  async function createMinimalBook() {
    admin.createBook.mockResolvedValue(BOOK);
    const user = userEvent.setup();
    renderRoutes('/gestion/livres/nouveau');
    await user.type(await screen.findByLabelText(/ISBN/), ISBN);
    await user.type(screen.getByLabelText('Titre'), 'Les Jardins de brume');
    await user.click(screen.getByRole('button', { name: 'Créer le livre' }));
    await screen.findByRole('heading', { name: 'Livre ajouté' });
    return user;
  }

  it('« Voir le livre ajouté » ouvre sa fiche de gestion', async () => {
    catalog.fetchBook.mockResolvedValue(BOOK);
    const user = await createMinimalBook();
    await user.click(screen.getByRole('link', { name: 'Voir le livre ajouté' }));
    expect(await screen.findByRole('heading', { name: 'Modifier « Les Jardins de brume »' })).toBeTruthy();
    expect(catalog.fetchBook).toHaveBeenCalledWith(ISBN, { includeRetired: true }, expect.anything());
  });

  it('« Encoder un nouveau livre » ferme la confirmation et place le curseur sur l’ISBN', async () => {
    const user = await createMinimalBook();
    await user.click(screen.getByRole('button', { name: 'Encoder un nouveau livre' }));
    expect(screen.queryByRole('heading', { name: 'Livre ajouté' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText(/ISBN/));
  });

  it('« Retour à la liste des livres » recharge la liste depuis l’API', async () => {
    catalog.fetchBooks.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 });
    const user = await createMinimalBook();
    await user.click(screen.getByRole('link', { name: 'Retour à la liste des livres' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Livres' })).toBeTruthy();
    expect(catalog.fetchBooks).toHaveBeenCalled();
  });

  it('garde la saisie si l’API refuse la création (pas de confirmation)', async () => {
    admin.createBook.mockRejectedValue(conflict('Ce livre existe déjà dans le catalogue.'));
    const user = userEvent.setup();
    renderRoutes('/gestion/livres/nouveau');
    await user.type(await screen.findByLabelText(/ISBN/), ISBN);
    await user.type(screen.getByLabelText('Titre'), 'Les Jardins de brume');
    await user.click(screen.getByRole('button', { name: 'Créer le livre' }));
    expect(await screen.findByText('Ce livre existe déjà dans le catalogue.')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Livre ajouté' })).toBeNull();
    expect(screen.getByLabelText('Titre').value).toBe('Les Jardins de brume');
    expect(screen.getByLabelText(/ISBN/).value).toBe(ISBN);
  });
});

describe('Création d’un livre : auteurs', () => {
  const DURAND = { id: '22222222-2222-4222-8222-222222222222', firstName: 'Paul', lastName: 'Durand' };
  const NOUVEL = { id: '33333333-3333-4333-8333-333333333333', firstName: 'Iris', lastName: 'Nouvel' };

  it('charge tous les auteurs page par page dans la liste déroulante', async () => {
    catalog.fetchAuthors.mockImplementation(async ({ page }) =>
      page === 1
        ? { items: [DURAND], page: 1, pageSize: 100, total: 2 }
        : { items: [MARTEL], page: 2, pageSize: 100, total: 2 },
    );
    renderRoutes('/gestion/livres/nouveau');
    const select = await screen.findByLabelText('Auteur existant');
    await screen.findByRole('option', { name: 'Martel, Léonie' });
    expect([...select.options].map((option) => option.textContent)).toEqual([
      'Choisir un auteur',
      'Durand, Paul',
      'Martel, Léonie',
    ]);
    expect(catalog.fetchAuthors).toHaveBeenCalledTimes(2);
  });

  it('ajoute plusieurs auteurs existants et un nouvel auteur créé dans la foulée', async () => {
    catalog.fetchAuthors.mockResolvedValue({ items: [DURAND, MARTEL], page: 1, pageSize: 100, total: 2 });
    admin.createAuthor.mockResolvedValue({ ...NOUVEL, writingStyle: null });
    admin.createBook.mockResolvedValue(BOOK);
    catalog.fetchBook.mockResolvedValue(BOOK);
    const user = userEvent.setup();
    renderRoutes('/gestion/livres/nouveau');

    const select = await screen.findByLabelText('Auteur existant');
    await screen.findByRole('option', { name: 'Martel, Léonie' });
    await user.selectOptions(select, 'Martel, Léonie');
    await user.click(screen.getByRole('button', { name: "Ajouter l'auteur" }));
    // Déjà choisi : retiré de la liste, impossible de l'ajouter deux fois.
    expect(screen.queryByRole('option', { name: 'Martel, Léonie' })).toBeNull();
    await user.selectOptions(select, 'Durand, Paul');
    await user.click(screen.getByRole('button', { name: "Ajouter l'auteur" }));

    // Entrée dans le champ du nouvel auteur crée l'auteur, sans envoyer le livre.
    await user.type(screen.getByLabelText('Nom'), 'Nouvel');
    await user.type(screen.getByLabelText('Prénom (facultatif)'), 'Iris{Enter}');
    expect(admin.createAuthor).toHaveBeenCalledWith({ lastName: 'Nouvel', firstName: 'Iris' });
    expect(admin.createBook).not.toHaveBeenCalled();
    expect(await screen.findByText('Auteur « Iris Nouvel » créé et ajouté.')).toBeTruthy();
    expect(screen.getByLabelText('Nom').value).toBe('');

    const chosen = within(screen.getByRole('list', { name: 'Auteurs du livre' }));
    expect(chosen.getAllByRole('listitem').map((item) => item.firstChild.textContent.trim())).toEqual([
      'Léonie Martel',
      'Paul Durand',
      'Iris Nouvel',
    ]);

    // Retirer remet l'auteur dans la liste déroulante.
    await user.click(screen.getByRole('button', { name: 'Retirer Paul Durand' }));
    expect(screen.getByRole('option', { name: 'Durand, Paul' })).toBeTruthy();

    await user.type(screen.getByLabelText(/ISBN/), ISBN);
    await user.type(screen.getByLabelText('Titre'), 'Les Jardins de brume');
    await user.selectOptions(screen.getByLabelText('Catégorie'), '1');
    await user.type(screen.getByLabelText("Maison d'édition des exemplaires"), 'Éditions Fictives');
    await user.click(screen.getByRole('button', { name: 'Créer le livre' }));
    expect(admin.createBook).toHaveBeenCalledWith(expect.objectContaining({ authorIds: [MARTEL.id, NOUVEL.id] }));
  });

  it('affiche sous le champ Nom le refus de l’API et n’ajoute aucun auteur', async () => {
    admin.createAuthor.mockRejectedValue(validationError({ lastName: 'Le nom est obligatoire.' }));
    const user = userEvent.setup();
    renderRoutes('/gestion/livres/nouveau');

    await user.click(await screen.findByRole('button', { name: 'Créer et ajouter' }));
    const lastName = screen.getByLabelText('Nom');
    expect(await screen.findByText('Le nom est obligatoire.')).toBeTruthy();
    expect(lastName.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Aucun auteur.')).toBeTruthy();
  });

  it('signale l’échec du chargement de la liste sans bloquer la création d’un auteur', async () => {
    catalog.fetchAuthors.mockRejectedValue(new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Une erreur inattendue est survenue.' }));
    renderRoutes('/gestion/livres/nouveau');
    expect(await screen.findByText('Une erreur inattendue est survenue.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Créer et ajouter' })).toBeTruthy();
  });
});

describe('Création d’un livre : exemplaires', () => {
  it('affiche sous leurs champs les erreurs de nombre et de maison d’édition', async () => {
    admin.createBook.mockRejectedValue(
      validationError({ copyCount: 'Entre 1 et 50 exemplaires.', publisher: "La maison d'édition est obligatoire." }),
    );
    const user = userEvent.setup();
    renderRoutes('/gestion/livres/nouveau');

    const copyCount = await screen.findByLabelText(/Nombre d'exemplaires disponibles/);
    await user.clear(copyCount);
    await user.type(copyCount, '0');
    await user.click(screen.getByRole('button', { name: 'Créer le livre' }));

    expect(await screen.findByText('Entre 1 et 50 exemplaires.')).toBeTruthy();
    expect(copyCount.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText("Maison d'édition des exemplaires").getAttribute('aria-invalid')).toBe('true');
    expect(admin.createBook).toHaveBeenCalledWith(expect.objectContaining({ copyCount: 0, publisher: '' }));
  });
});

describe('Modification d’un livre', () => {
  it('ne propose pas le nombre d’exemplaires (géré exemplaire par exemplaire)', async () => {
    catalog.fetchBook.mockResolvedValue(BOOK);
    renderRoutes(`/gestion/livres/${ISBN}`);
    await screen.findByRole('button', { name: 'Enregistrer les modifications' });
    expect(screen.queryByLabelText(/Nombre d'exemplaires disponibles/)).toBeNull();
    expect(screen.queryByLabelText("Maison d'édition des exemplaires")).toBeNull();
  });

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

const AUTHOR_DETAIL = {
  ...MARTEL,
  writingStyle: 'Une prose douce et sensorielle.',
  books: [
    { isbn: ISBN, title: 'Les Jardins de brume', category: 'Roman', available: true },
    { isbn: '9791099999028', title: 'Le Dernier Passage du phare', category: 'Roman', available: false },
  ],
};

describe("Fiche d'un auteur", () => {
  it('mène de la fiche du livre à la fiche de son auteur', async () => {
    catalog.fetchBook.mockResolvedValue(BOOK);
    catalog.fetchAuthor.mockResolvedValue(AUTHOR_DETAIL);
    const user = userEvent.setup();
    renderRoutes(`/catalogue/${ISBN}`);

    await user.click(await screen.findByRole('link', { name: 'Léonie Martel' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Léonie Martel' })).toBeTruthy();
    expect(catalog.fetchAuthor).toHaveBeenCalledWith(MARTEL.id, expect.anything());
  });

  it("affiche le style d'écriture et chaque ouvrage avec sa disponibilité et un lien vers sa fiche", async () => {
    catalog.fetchAuthor.mockResolvedValue(AUTHOR_DETAIL);
    renderRoutes(`/catalogue/auteurs/${MARTEL.id}`);

    const style = await screen.findByRole('region', { name: "Style d'écriture" });
    expect(within(style).getByText('Une prose douce et sensorielle.')).toBeTruthy();
    const books = screen.getByRole('region', { name: 'Ouvrages disponibles dans la bibliothèque' });
    const items = within(books).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByRole('link', { name: 'Les Jardins de brume' }).getAttribute('href')).toBe(`/catalogue/${ISBN}`);
    expect(within(items[0]).getByText('Disponible')).toBeTruthy();
    expect(within(items[1]).getByText('Indisponible')).toBeTruthy();
  });

  it('affiche un message quand le style ou les ouvrages manquent', async () => {
    catalog.fetchAuthor.mockResolvedValue({ ...MARTEL, writingStyle: null, books: [] });
    renderRoutes(`/catalogue/auteurs/${MARTEL.id}`);

    expect(await screen.findByText("Aucune description n'est disponible pour cet auteur.")).toBeTruthy();
    expect(screen.getByText("Aucun ouvrage de cet auteur n'est actuellement au catalogue.")).toBeTruthy();
  });

  // Sécurité (A03) : une description contenant du HTML s'affiche comme du texte.
  it("affiche un style d'écriture contenant du HTML tel quel, sans l'interpréter", async () => {
    const writingStyle = '<img src=x onerror="alert(1)"><b>Gras</b>';
    catalog.fetchAuthor.mockResolvedValue({ ...AUTHOR_DETAIL, writingStyle });
    const { container } = renderRoutes(`/catalogue/auteurs/${MARTEL.id}`);

    expect((await screen.findByText(writingStyle)).textContent).toBe(writingStyle);
    expect(container.querySelector('img, b')).toBeNull();
  });

  it('affiche un message clair pour un auteur inconnu (404)', async () => {
    catalog.fetchAuthor.mockRejectedValue(new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Auteur introuvable.' }));
    renderRoutes('/catalogue/auteurs/inconnu');
    expect((await screen.findByRole('alert')).textContent).toBe("Cet auteur n'existe pas ou n'est plus au catalogue.");
  });
});

describe('Auteurs et catégories', () => {
  it("crée un auteur avec son style d'écriture", async () => {
    catalog.fetchAuthors.mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 0 });
    admin.createAuthor.mockResolvedValue({ ...MARTEL, writingStyle: 'Phrases courtes.' });
    const user = userEvent.setup();
    renderRoutes('/gestion/auteurs');

    await user.type(await screen.findByLabelText('Nom'), 'Martel');
    await user.type(screen.getByLabelText('Prénom (facultatif)'), 'Léonie');
    const style = screen.getByLabelText("Style d'écriture (facultatif)");
    expect(style.getAttribute('maxlength')).toBe('500');
    await user.type(style, 'Phrases courtes.');
    await user.click(screen.getByRole('button', { name: "Ajouter l'auteur" }));
    expect(admin.createAuthor).toHaveBeenCalledWith({ lastName: 'Martel', firstName: 'Léonie', writingStyle: 'Phrases courtes.' });
  });

  it("charge le style d'écriture avant la modification, l'envoie et affiche son erreur sous le champ", async () => {
    catalog.fetchAuthors.mockResolvedValue({ items: [MARTEL], page: 1, pageSize: 10, total: 1 });
    catalog.fetchAuthor.mockResolvedValue(AUTHOR_DETAIL);
    admin.updateAuthor.mockRejectedValueOnce(validationError({ writingStyle: '500 caractères au maximum.' }));
    const user = userEvent.setup();
    renderRoutes('/gestion/auteurs');

    // Le nom mène à la fiche publique de l'auteur.
    expect((await screen.findByRole('link', { name: 'Léonie Martel' })).getAttribute('href')).toBe(`/catalogue/auteurs/${MARTEL.id}`);
    await user.click(screen.getByRole('button', { name: 'Modifier Léonie Martel' }));
    const field = await screen.findByLabelText("Style d'écriture (facultatif)", { selector: `#author-${MARTEL.id}-style` });
    expect(field.value).toBe('Une prose douce et sensorielle.');
    await user.clear(field);
    await user.type(field, 'Nouveau style.');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(admin.updateAuthor).toHaveBeenCalledWith(MARTEL.id, { lastName: 'Martel', firstName: 'Léonie', writingStyle: 'Nouveau style.' });
    expect((await screen.findByText('500 caractères au maximum.')).id).toBe(`author-${MARTEL.id}-style-error`);
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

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
