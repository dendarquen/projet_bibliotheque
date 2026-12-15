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
import { fetchCurrentUser, login, logout } from '../api/authApi.js';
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

  const signIn = useCallback(async (email, password) => {
    const { user } = await login(email, password);
    setState({ status: 'authenticated', user });
    return user;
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

  const value = useMemo(() => ({ ...state, signIn, signOut }), [state, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth doit être utilisé sous <AuthProvider>.');
  return context;
}
