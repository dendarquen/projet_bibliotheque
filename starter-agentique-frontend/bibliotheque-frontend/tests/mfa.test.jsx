// @vitest-environment jsdom
// Double authentification du bibliothécaire (audit OWASP du 2026-12-21,
// contrôle 7.2).
//
// L'API est simulée (données fictives : clé et codes inventés). On vérifie :
// la connexion en deux étapes (le mot de passe seul n'ouvre rien), les refus
// (code faux, délai dépassé, compte verrouillé), le code de secours,
// l'activation imposée avant la gestion, l'affichage unique des codes de
// secours, l'accessibilité de chaque écran et l'absence de tout stockage
// dans le navigateur.

import axe from 'axe-core';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/httpClient.js';
import { AppRoutes } from '../src/App.jsx';
import { AuthProvider } from '../src/auth/AuthContext.jsx';

vi.mock('../src/api/authApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  login: vi.fn(),
  logout: vi.fn(),
  fetchCurrentUser: vi.fn(),
  verifyMfaLogin: vi.fn(),
  startMfaSetup: vi.fn(),
  confirmMfaSetup: vi.fn(),
}));
const authApi = await import('../src/api/authApi.js');

const LIBRARIAN = { id: 'b1', role: 'bibliothecaire', firstName: null, mustChangePassword: false, mfaSetupRequired: false };
const NOT_ENROLLED = { ...LIBRARIAN, mfaSetupRequired: true };
const SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'; // clé fictive
const RECOVERY = Array.from({ length: 10 }, (_, i) => `ABCDE-FGH${String.fromCharCode(74 + i)}2`);
const anonymous = () => authApi.fetchCurrentUser.mockRejectedValue(new ApiError({ status: 401, code: 'UNAUTHENTICATED', message: 'x' }));

function renderApp(url) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

async function expectNoViolations() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  const results = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
}

async function passwordStep(user) {
  await user.type(await screen.findByLabelText('Adresse e-mail'), 'biblio@example.test');
  await user.type(screen.getByLabelText('Mot de passe'), 'Mot-de-passe-fictif');
  await user.click(screen.getByRole('button', { name: 'Se connecter' }));
  return screen.findByLabelText('Code de vérification');
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(callback, 0));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  expect(localStorage.length + sessionStorage.length).toBe(0);
});

describe('Connexion en deux étapes', () => {
  it("demande le code après le mot de passe, puis ouvre la gestion", async () => {
    anonymous();
    authApi.login.mockResolvedValue({ mfaRequired: true });
    authApi.verifyMfaLogin.mockResolvedValue({ user: LIBRARIAN });
    const user = userEvent.setup();
    renderApp('/connexion');
    const field = await passwordStep(user);
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('autocomplete')).toBe('one-time-code');
    expect(field.getAttribute('inputmode')).toBe('numeric');
    // Le mot de passe a disparu de la page.
    expect(screen.queryByLabelText('Mot de passe')).toBeNull();
    await expectNoViolations();

    await user.type(field, '123456');
    await user.click(screen.getByRole('button', { name: 'Valider' }));
    expect(authApi.verifyMfaLogin).toHaveBeenCalledWith('123456');
    expect(await screen.findByRole('heading', { level: 1, name: /Gestion|Espace/ })).toBeTruthy();
  });

  it("refuse une saisie qui n'est pas 6 chiffres sans appeler l'API, et affiche le refus du serveur", async () => {
    anonymous();
    authApi.login.mockResolvedValue({ mfaRequired: true });
    authApi.verifyMfaLogin.mockRejectedValue(new ApiError({ status: 400, code: 'VALIDATION_ERROR', message: 'Code incorrect.' }));
    const user = userEvent.setup();
    renderApp('/connexion');
    const field = await passwordStep(user);
    await user.type(field, '12a4');
    await user.click(screen.getByRole('button', { name: 'Valider' }));
    expect(screen.getByText('Saisissez les 6 chiffres affichés par votre application.')).toBeTruthy();
    expect(authApi.verifyMfaLogin).not.toHaveBeenCalled();

    await user.clear(field);
    await user.type(field, '654321');
    await user.click(screen.getByRole('button', { name: 'Valider' }));
    expect(await screen.findByText(/Code incorrect\. Attendez le code suivant/)).toBeTruthy();
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.value).toBe('');
  });

  it("délai dépassé ou compte verrouillé : retour au mot de passe avec le message du serveur", async () => {
    anonymous();
    authApi.login.mockResolvedValue({ mfaRequired: true });
    authApi.verifyMfaLogin.mockRejectedValue(new ApiError({ status: 401, code: 'UNAUTHENTICATED', message: 'Délai dépassé : reconnectez-vous.' }));
    const user = userEvent.setup();
    renderApp('/connexion');
    await user.type(await passwordStep(user), '123456');
    await user.click(screen.getByRole('button', { name: 'Valider' }));
    expect(await screen.findByText('Délai dépassé : reconnectez-vous.')).toBeTruthy();
    expect(screen.getByLabelText('Mot de passe')).toBeTruthy();
  });

  it('accepte un code de secours et dit combien il en reste', async () => {
    anonymous();
    authApi.login.mockResolvedValue({ mfaRequired: true });
    authApi.verifyMfaLogin.mockResolvedValue({ user: LIBRARIAN, recoveryCodesLeft: 2 });
    const user = userEvent.setup();
    renderApp('/connexion');
    await passwordStep(user);
    await user.click(screen.getByRole('button', { name: /utiliser un code de secours/ }));
    const field = await screen.findByLabelText('Code de secours');
    await waitFor(() => expect(document.activeElement).toBe(field));
    await user.type(field, 'abcde-fghjk');
    await user.click(screen.getByRole('button', { name: 'Valider' }));
    expect(authApi.verifyMfaLogin).toHaveBeenCalledWith('abcde-fghjk');
    expect(await screen.findByRole('heading', { name: 'Connecté avec un code de secours' })).toBeTruthy();
    expect(screen.getByText(/Il vous en reste peu/)).toBeTruthy();
    await expectNoViolations();
    await user.click(screen.getByRole('link', { name: 'Continuer' }));
    expect(await screen.findByRole('heading', { level: 1, name: /Gestion|Espace/ })).toBeTruthy();
  });
});

describe('Activation de la double authentification', () => {
  it("renvoie vers l'activation toute page de gestion tant qu'elle n'est pas faite", async () => {
    authApi.fetchCurrentUser.mockResolvedValue({ user: NOT_ENROLLED });
    renderApp('/gestion/clients');
    expect(await screen.findByRole('heading', { level: 1, name: 'Double authentification' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Générer ma clé' })).toBeTruthy();
    await expectNoViolations();
  });

  it('montre la clé, confirme par un code, puis affiche les 10 codes de secours une seule fois', async () => {
    authApi.fetchCurrentUser.mockResolvedValue({ user: NOT_ENROLLED });
    authApi.startMfaSetup.mockResolvedValue({ secret: SECRET, otpauthUri: `otpauth://totp/x?secret=${SECRET}` });
    authApi.confirmMfaSetup
      .mockRejectedValueOnce(new ApiError({ status: 400, code: 'VALIDATION_ERROR', message: 'Code incorrect.' }))
      .mockResolvedValueOnce({ recoveryCodes: RECOVERY, user: LIBRARIAN });
    const user = userEvent.setup();
    renderApp('/double-authentification');
    await user.click(await screen.findByRole('button', { name: 'Générer ma clé' }));
    expect(await screen.findByText('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP')).toBeTruthy();
    expect(screen.getByRole('link', { name: "Ouvrir dans l'application" }).getAttribute('href')).toMatch(/^otpauth:\/\//);
    await waitFor(() => expect(document.activeElement?.textContent).toMatch(/Enregistrer la clé/));
    await expectNoViolations();

    const field = screen.getByLabelText(/Code affiché par l'application/);
    await user.type(field, '12');
    await user.click(screen.getByRole('button', { name: 'Activer la double authentification' }));
    expect(authApi.confirmMfaSetup).not.toHaveBeenCalled();
    await user.clear(field);
    await user.type(field, '111111');
    await user.click(screen.getByRole('button', { name: 'Activer la double authentification' }));
    expect(await screen.findByText(/Code incorrect\. Vérifiez la clé/)).toBeTruthy();

    await user.type(field, '222222');
    await user.click(screen.getByRole('button', { name: 'Activer la double authentification' }));
    expect(await screen.findByRole('heading', { name: 'Double authentification activée' })).toBeTruthy();
    expect(screen.getAllByRole('listitem').filter((item) => RECOVERY.includes(item.textContent))).toHaveLength(10);
    // La clé n'est plus affichée.
    expect(screen.queryByText(/JBSW/)).toBeNull();
    await expectNoViolations();

    await user.click(screen.getByRole('link', { name: /aller à la gestion/ }));
    expect(await screen.findByRole('heading', { level: 1, name: /Gestion|Espace/ })).toBeTruthy();
  });

  it("déjà active : l'indique, sans proposer de nouvelle clé", async () => {
    authApi.fetchCurrentUser.mockResolvedValue({ user: LIBRARIAN });
    renderApp('/double-authentification');
    expect(await screen.findByText('La double authentification de votre compte est active.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Générer ma clé' })).toBeNull();
  });

  it("refuse la page à un client", async () => {
    authApi.fetchCurrentUser.mockResolvedValue({ user: { id: 'c1', role: 'client', firstName: 'Alice', mustChangePassword: false, mfaSetupRequired: false } });
    renderApp('/double-authentification');
    expect(await screen.findByRole('heading', { level: 1, name: 'Accès refusé' })).toBeTruthy();
    expect(authApi.startMfaSetup).not.toHaveBeenCalled();
  });
});
