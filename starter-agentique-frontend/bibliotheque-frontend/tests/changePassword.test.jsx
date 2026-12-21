// @vitest-environment jsdom
// Mot de passe provisoire et changement de mot de passe (audit OWASP du
// 2026-12-21, contrôle 7.4).
//
// L'API est simulée (données fictives). On vérifie : le passage imposé par
// l'écran « Mon mot de passe » tant que le mot de passe est provisoire, les
// contrôles immédiats, l'affichage des refus du serveur, le message d'un
// provisoire expiré, et l'absence de tout stockage dans le navigateur.

import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/httpClient.js';
import { AppRoutes } from '../src/App.jsx';
import { AuthProvider } from '../src/auth/AuthContext.jsx';

vi.mock('../src/api/authApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  login: vi.fn(),
  logout: vi.fn(),
  fetchCurrentUser: vi.fn(),
  changePassword: vi.fn(),
}));
vi.mock('../src/api/loansApi.js', () => ({
  fetchMyLoans: vi.fn().mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 }),
}));
const authApi = await import('../src/api/authApi.js');

const PROVISIONAL = { id: 'c1', role: 'client', firstName: 'Alice', mustChangePassword: true };
const CHANGED = { ...PROVISIONAL, mustChangePassword: false };
const TEMPORARY = 'Provisoire-fictif-24-car';
const CHOSEN = 'Une phrase assez longue';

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

async function fill(user, { current = TEMPORARY, next = CHOSEN, confirmation = next } = {}) {
  await screen.findByRole('button', { name: 'Enregistrer mon mot de passe' });
  if (current) await user.type(screen.getByLabelText(/Mot de passe provisoire|Mot de passe actuel/), current);
  if (next) await user.type(screen.getByLabelText(/^Nouveau mot de passe/), next);
  if (confirmation) await user.type(screen.getByLabelText(/^Confirmer le nouveau mot de passe/), confirmation);
  await user.click(screen.getByRole('button', { name: 'Enregistrer mon mot de passe' }));
}

describe('Mot de passe provisoire', () => {
  it("après connexion, impose l'écran « Mon mot de passe » avant l'espace client", async () => {
    authApi.fetchCurrentUser.mockRejectedValue(new ApiError({ status: 401, code: 'UNAUTHENTICATED', message: 'x' }));
    authApi.login.mockResolvedValue({ user: PROVISIONAL });
    const user = userEvent.setup();
    renderApp('/connexion');
    await user.type(await screen.findByLabelText('Adresse e-mail'), 'alice.fictive@example.test');
    await user.type(screen.getByLabelText('Mot de passe'), TEMPORARY);
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Mon mot de passe' })).toBeTruthy();
    expect(screen.getByText(/reçu au guichet est provisoire/)).toBeTruthy();
    expect(screen.getByLabelText(/Mot de passe provisoire/)).toBeTruthy();
  });

  it("renvoie vers « Mon mot de passe » toute page protégée ouverte directement", async () => {
    authApi.fetchCurrentUser.mockResolvedValue({ user: PROVISIONAL });
    renderApp('/mon-espace/souhaits');
    expect(await screen.findByRole('heading', { level: 1, name: 'Mon mot de passe' })).toBeTruthy();
  });

  it("vérifie les saisies avant tout envoi : longueur, différent de l'actuel, confirmation", async () => {
    authApi.fetchCurrentUser.mockResolvedValue({ user: PROVISIONAL });
    const user = userEvent.setup();
    renderApp('/mon-mot-de-passe');
    await screen.findByRole('heading', { level: 1, name: 'Mon mot de passe' });

    await fill(user, { next: 'court' });
    expect(screen.getByText('Au moins 12 caractères.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Nouveau mot de passe/)));

    await user.clear(screen.getByLabelText(/Mot de passe provisoire/));
    await user.clear(screen.getByLabelText(/^Nouveau mot de passe/));
    await user.clear(screen.getByLabelText(/^Confirmer/));
    await fill(user, { next: TEMPORARY });
    expect(screen.getByText("Le nouveau mot de passe doit être différent de l'actuel.")).toBeTruthy();

    await user.clear(screen.getByLabelText(/Mot de passe provisoire/));
    await user.clear(screen.getByLabelText(/^Nouveau mot de passe/));
    await user.clear(screen.getByLabelText(/^Confirmer/));
    await fill(user, { confirmation: 'Une autre phrase longue' });
    expect(screen.getByText('Les deux saisies ne sont pas identiques.')).toBeTruthy();
    expect(authApi.changePassword).not.toHaveBeenCalled();
  });

  it("enregistre le nouveau mot de passe puis ouvre l'accès à l'espace client", async () => {
    authApi.fetchCurrentUser.mockResolvedValue({ user: PROVISIONAL });
    authApi.changePassword.mockResolvedValue({ user: CHANGED });
    const user = userEvent.setup();
    renderApp('/mon-mot-de-passe');
    await screen.findByLabelText(/Mot de passe provisoire/);
    await fill(user);
    expect(authApi.changePassword).toHaveBeenCalledWith(TEMPORARY, CHOSEN);
    expect(await screen.findByRole('heading', { name: 'Mot de passe modifié' })).toBeTruthy();
    await user.click(screen.getByRole('link', { name: 'Aller à mon espace' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Mon espace' })).toBeTruthy();
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  it('affiche le refus du serveur sur le champ concerné et vide les champs', async () => {
    authApi.fetchCurrentUser.mockResolvedValue({ user: CHANGED });
    authApi.changePassword.mockRejectedValue(new ApiError({
      status: 400, code: 'VALIDATION_ERROR', message: 'Mot de passe invalide.',
      fields: { currentPassword: 'Mot de passe actuel incorrect.' },
    }));
    const user = userEvent.setup();
    renderApp('/mon-mot-de-passe');
    await fill(user, { current: 'pas-le-bon-mot-de-passe' });
    expect(await screen.findByText('Mot de passe actuel incorrect.')).toBeTruthy();
    expect(screen.getByLabelText('Mot de passe actuel').value).toBe('');
    expect(screen.getByLabelText(/^Nouveau mot de passe/).value).toBe('');
  });

  it('dit d\'aller au guichet quand le mot de passe provisoire a expiré', async () => {
    authApi.fetchCurrentUser.mockRejectedValue(new ApiError({ status: 401, code: 'UNAUTHENTICATED', message: 'x' }));
    authApi.login.mockRejectedValue(new ApiError({
      status: 401, code: 'TEMPORARY_PASSWORD_EXPIRED',
      message: 'Votre mot de passe provisoire a expiré. Adressez-vous au guichet de la bibliothèque pour en recevoir un nouveau.',
    }));
    const user = userEvent.setup();
    renderApp('/connexion');
    await user.type(await screen.findByLabelText('Adresse e-mail'), 'alice.fictive@example.test');
    await user.type(screen.getByLabelText('Mot de passe'), TEMPORARY);
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/guichet/);
  });

  it('envoie un visiteur non connecté vers la connexion', async () => {
    authApi.fetchCurrentUser.mockRejectedValue(new ApiError({ status: 401, code: 'UNAUTHENTICATED', message: 'x' }));
    renderApp('/mon-mot-de-passe');
    expect(await screen.findByRole('heading', { level: 1, name: 'Connexion' })).toBeTruthy();
  });
});
