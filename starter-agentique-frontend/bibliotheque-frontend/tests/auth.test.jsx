// @vitest-environment jsdom
// Tests du parcours d'authentification côté interface (jalon 3).
//
// L'API d'authentification est simulée (aucun backend ni donnée réelle) ;
// AuthProvider, gardes de route, page de connexion et en-tête sont les vrais.
// Pourquoi tester aussi l'absence de stockage : la session ne doit exister que
// dans le cookie HttpOnly géré par le navigateur, jamais dans localStorage.

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/httpClient.js';
import { AppRoutes } from '../src/App.jsx';
import { AuthProvider } from '../src/auth/AuthContext.jsx';
import { safeRedirectTarget } from '../src/auth/roles.js';
import { ErrorBoundary } from '../src/components/ErrorBoundary.jsx';

vi.mock('../src/api/authApi.js', () => ({ login: vi.fn(), logout: vi.fn(), fetchCurrentUser: vi.fn() }));
vi.mock('../src/api/catalogApi.js', () => ({
  CATALOG_PAGE_SIZE: 10,
  fetchCategories: vi.fn().mockResolvedValue({ items: [] }),
  fetchBooks: vi.fn().mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 0 }),
}));
vi.mock('../src/api/healthApi.js', () => ({ fetchHealth: vi.fn().mockResolvedValue({ status: 'ok' }) }));
// Espace client (jalon 5) : liste d'emprunts vide, sans réseau.
vi.mock('../src/api/loansApi.js', () => ({
  fetchMyLoans: vi.fn().mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 }),
}));
const { fetchCurrentUser, login, logout } = await import('../src/api/authApi.js');

const CLIENT = { id: 'c1', role: 'client', firstName: 'Alice' };
const LIBRARIAN = { id: 'b1', role: 'bibliothecaire', firstName: null };
const unauthenticated = () => new ApiError({ status: 401, code: 'UNAUTHENTICATED', message: 'Veuillez vous connecter.' });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

function renderApp(url) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

async function fillLogin(user, password = 'mot-de-passe-fictif') {
  await user.type(screen.getByLabelText('Adresse e-mail'), 'alice.fictive@example.test');
  await user.type(screen.getByLabelText('Mot de passe'), password);
  await user.click(screen.getByRole('button', { name: 'Se connecter' }));
}

describe('Connexion', () => {
  it('connecte un client, le redirige vers son espace, sans rien stocker dans le navigateur', async () => {
    fetchCurrentUser.mockRejectedValue(unauthenticated());
    login.mockResolvedValue({ user: CLIENT });
    const user = userEvent.setup();
    renderApp('/connexion');

    await fillLogin(user);

    expect(await screen.findByRole('heading', { name: 'Mon espace' })).toBeTruthy();
    expect(login).toHaveBeenCalledWith('alice.fictive@example.test', 'mot-de-passe-fictif');
    expect(screen.getByText('Bonjour Alice')).toBeTruthy();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('propose la saisie automatique des gestionnaires de mots de passe', async () => {
    fetchCurrentUser.mockRejectedValue(unauthenticated());
    renderApp('/connexion');
    expect((await screen.findByLabelText('Adresse e-mail')).getAttribute('autocomplete')).toBe('username');
    expect(screen.getByLabelText('Mot de passe').getAttribute('autocomplete')).toBe('current-password');
  });

  it('affiche un message unique sur 401 et vide le mot de passe', async () => {
    fetchCurrentUser.mockRejectedValue(unauthenticated());
    login.mockRejectedValue(new ApiError({ status: 401, code: 'UNAUTHENTICATED', message: 'Identifiants incorrects.' }));
    const user = userEvent.setup();
    renderApp('/connexion');

    await fillLogin(user);

    expect((await screen.findByRole('alert')).textContent).toBe('Identifiants incorrects.');
    expect(screen.getByLabelText('Mot de passe').value).toBe('');
  });

  it('signale la limitation des tentatives (429)', async () => {
    fetchCurrentUser.mockRejectedValue(unauthenticated());
    login.mockRejectedValue(new ApiError({ status: 429, code: 'RATE_LIMITED', message: 'x' }));
    const user = userEvent.setup();
    renderApp('/connexion');

    await fillLogin(user);

    expect((await screen.findByRole('alert')).textContent).toBe('Trop de tentatives, réessayez plus tard.');
  });

  it('désactive le bouton pendant l\'envoi (pas de double soumission)', async () => {
    fetchCurrentUser.mockRejectedValue(unauthenticated());
    login.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderApp('/connexion');

    await fillLogin(user);

    expect(screen.getByRole('button', { name: 'Connexion…' }).disabled).toBe(true);
  });
});

describe('Gardes de route', () => {
  it('renvoie un visiteur vers la connexion, puis vers la page demandée', async () => {
    fetchCurrentUser.mockRejectedValue(unauthenticated());
    login.mockResolvedValue({ user: LIBRARIAN });
    const user = userEvent.setup();
    renderApp('/gestion');

    expect(await screen.findByRole('heading', { name: 'Connexion' })).toBeTruthy();
    // Après la redirection, Layout met à jour le titre de l'onglet et, selon
    // le rythme d'affichage, déplace le focus sur le contenu principal, dans
    // la même image (requestAnimationFrame). Pourquoi attendre ce titre : sur
    // une machine chargée, le déplacement survenait APRÈS le début de la
    // saisie et l'e-mail tapé partait ailleurs (test instable, pas un défaut
    // de l'application). Titre posé = focus réglé : la saisie est sûre.
    await waitFor(() => expect(document.title).toBe('Connexion — Bibliothèque'));
    await fillLogin(user);
    expect(await screen.findByRole('heading', { name: 'Gestion' })).toBeTruthy();
  });

  it('restaure la session au chargement (GET /api/auth/me)', async () => {
    fetchCurrentUser.mockResolvedValue({ user: CLIENT });
    renderApp('/mon-espace');
    expect(await screen.findByRole('heading', { name: 'Mon espace' })).toBeTruthy();
  });

  it('refuse l\'espace bibliothécaire à un client', async () => {
    fetchCurrentUser.mockResolvedValue({ user: CLIENT });
    renderApp('/gestion');
    expect(await screen.findByRole('heading', { name: 'Accès refusé' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Gestion' })).toBeNull();
  });

  it('redirige un utilisateur déjà connecté qui ouvre /connexion', async () => {
    fetchCurrentUser.mockResolvedValue({ user: LIBRARIAN });
    renderApp('/connexion');
    expect(await screen.findByRole('heading', { name: 'Gestion' })).toBeTruthy();
  });
});

describe('Déconnexion', () => {
  it('appelle l\'API puis repasse en visiteur', async () => {
    fetchCurrentUser.mockResolvedValue({ user: CLIENT });
    logout.mockResolvedValue(null);
    const user = userEvent.setup();
    renderApp('/mon-espace');

    await user.click(await screen.findByRole('button', { name: 'Se déconnecter' }));

    expect(logout).toHaveBeenCalledOnce();
    expect(await screen.findByRole('link', { name: 'Connexion' })).toBeTruthy();
    expect(screen.queryByText('Bonjour Alice')).toBeNull();
  });

  it('reste connecté et prévient si le serveur ne confirme pas la déconnexion', async () => {
    fetchCurrentUser.mockResolvedValue({ user: CLIENT });
    logout.mockRejectedValue(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'x' }));
    const user = userEvent.setup();
    renderApp('/mon-espace');

    await user.click(await screen.findByRole('button', { name: 'Se déconnecter' }));

    expect((await screen.findByRole('alert')).textContent).toBe('La déconnexion a échoué, veuillez réessayer.');
    expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeTruthy();
  });
});

describe('safeRedirectTarget (redirection ouverte)', () => {
  it.each([
    ['//site-pirate.example/x'],
    ['https://site-pirate.example'],
    ['/\\site-pirate.example'],
    ['/connexion'],
    [undefined],
    [{ pathname: '/gestion' }],
  ])('refuse %s et renvoie vers l\'accueil du rôle', (from) => {
    expect(safeRedirectTarget(from, 'client')).toBe('/mon-espace');
  });

  it('accepte un chemin interne', () => {
    expect(safeRedirectTarget('/catalogue?q=brume', 'client')).toBe('/catalogue?q=brume');
  });
});

// Cas réel : session du bibliothécaire terminée sur une page de gestion, puis
// connexion d'un client ; il doit arriver dans son espace, pas sur « Accès refusé ».
describe('safeRedirectTarget (page permise au rôle)', () => {
  it.each([
    ['/gestion/emprunts/nouveau', 'client', '/mon-espace'],
    ['/gestion', 'client', '/mon-espace'],
    ['/gestion?x=1', 'client', '/mon-espace'],
    ['/mon-espace/recommandations', 'bibliothecaire', '/gestion'],
    ['/mon-espace', 'bibliothecaire', '/gestion'],
  ])('ignore %s pour le rôle %s → %s', (from, role, expected) => {
    expect(safeRedirectTarget(from, role)).toBe(expected);
  });

  it.each([
    ['/gestion/livres', 'bibliothecaire'],
    ['/mon-espace/recommandations', 'client'],
    ['/catalogue/auteurs/a1', 'client'],
    ['/catalogue/auteurs/a1', 'bibliothecaire'],
    // Pas un espace réservé : seul le préfixe ressemble à « /gestion ».
    ['/gestionnaire', 'client'],
  ])('conserve %s pour le rôle %s', (from, role) => {
    expect(safeRedirectTarget(from, role)).toBe(from);
  });
});

describe('ErrorBoundary', () => {
  it('remplace un écran qui plante par un message neutre, sans détail technique', () => {
    const Broken = () => {
      throw new Error('détail interne secret');
    };
    // React journalise l'erreur interceptée dans la console : on la fait taire
    // pour garder une sortie de test lisible.
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );
    consoleError.mockRestore();

    expect(screen.getByRole('alert').textContent).toBe('Une erreur est survenue, veuillez réessayer.');
    expect(screen.queryByText(/détail interne/)).toBeNull();
  });
});
