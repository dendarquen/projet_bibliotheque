// État d'authentification partagé par toute l'interface.
//
// Comment : au chargement, GET /api/auth/me dit si une session existe ; l'état
// passe de « loading » à « authenticated » ou « anonymous ». Tout 401 reçu par
// n'importe quel appel (session expirée, compte désactivé) repasse en
// « anonymous » via le point d'accroche de httpClient.
// Pourquoi en mémoire seulement (jamais localStorage/sessionStorage) : le
// serveur reste la source de vérité ; un état stocké pourrait survivre à la
// session réelle ou être lu par un script injecté. L'état ne sert qu'à
// l'affichage : les droits sont toujours vérifiés par l'API.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  changePassword as requestPasswordChange,
  confirmMfaSetup,
  fetchCurrentUser,
  login,
  logout,
  verifyMfaLogin,
} from '../api/authApi.js';
import { ApiError, setUnauthenticatedHandler } from '../api/httpClient.js';

const AuthContext = createContext(null);

const ANONYMOUS = { status: 'anonymous', user: null };

export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', user: null });

  useEffect(() => {
    setUnauthenticatedHandler(() => setState(ANONYMOUS));
    const controller = new AbortController();
    fetchCurrentUser({ signal: controller.signal })
      .then(({ user }) => setState({ status: 'authenticated', user }))
      .catch((error) => {
        // Annulation volontaire (démontage) : rien à faire. Toute autre erreur
        // (401, serveur injoignable) : on affiche l'interface anonyme plutôt
        // qu'un chargement sans fin ; l'utilisateur pourra se reconnecter.
        if (error?.name !== 'AbortError') setState(ANONYMOUS);
      });
    return () => {
      controller.abort();
      setUnauthenticatedHandler(null);
    };
  }, []);

  // Renvoie { mfaRequired: true } quand un second facteur est attendu : l'état
  // reste « anonymous », car le mot de passe seul n'ouvre encore aucun droit.
  const signIn = useCallback(async (email, password) => {
    const result = await login(email, password);
    if (result.mfaRequired) return { mfaRequired: true };
    setState({ status: 'authenticated', user: result.user });
    return { user: result.user };
  }, []);

  // Étape 2 de la connexion (code à 6 chiffres ou code de secours).
  const verifyMfa = useCallback(async (code) => {
    const { user, recoveryCodesLeft } = await verifyMfaLogin(code);
    setState({ status: 'authenticated', user });
    return { user, recoveryCodesLeft };
  }, []);

  // Fin d'activation : l'utilisateur renvoyé (mfaSetupRequired à faux) remplace
  // le précédent ; les codes de secours sont rendus à la page, qui les montre
  // une seule fois sans les conserver ailleurs.
  const activateMfa = useCallback(async (code) => {
    const { user, recoveryCodes } = await confirmMfaSetup(code);
    setState({ status: 'authenticated', user });
    return recoveryCodes;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await logout();
    } catch (error) {
      // 401 : la session était déjà finie, le but est atteint. Autre erreur :
      // on la remonte, car la session peut encore exister côté serveur et
      // annoncer « déconnecté » serait trompeur (poste partagé).
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
    setState(ANONYMOUS);
  }, []);

  // Après un changement réussi, l'utilisateur renvoyé par l'API remplace le
  // précédent (mustChangePassword passe à faux : les gardes laissent passer).
  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const { user } = await requestPasswordChange(currentPassword, newPassword);
    setState({ status: 'authenticated', user });
    return user;
  }, []);

  const value = useMemo(
    () => ({ ...state, signIn, verifyMfa, activateMfa, signOut, changePassword }),
    [state, signIn, verifyMfa, activateMfa, signOut, changePassword],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth doit être utilisé sous <AuthProvider>.');
  return context;
}
