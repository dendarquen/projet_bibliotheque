// Routage de l'application.
//
// Pourquoi un routeur côté navigateur (react-router-dom, ADR-001) : chaque
// écran a une URL propre (favoris, bouton Précédent) sans recharger la page ni
// la session. La route « * » attrape toute adresse inconnue pour afficher une
// page claire plutôt qu'un écran vide.
// Pourquoi AuthProvider au-dessus des routes : en-tête, gardes et écrans lisent
// le même état de session, vérifié une seule fois au chargement.
// Les espaces protégés regroupent leurs routes sous une garde RequireRole :
// une nouvelle page ajoutée dans un espace est protégée sans y penser.

import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext.jsx';
import { RequireRole } from './auth/RequireRole.jsx';
import { ROLES } from './auth/roles.js';
import { Layout } from './components/Layout.jsx';
import { CatalogPage } from './pages/CatalogPage.jsx';
import { ClientHomePage } from './pages/ClientHomePage.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { LibrarianHomePage } from './pages/LibrarianHomePage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { PATHS } from './paths.js';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path={PATHS.home} element={<HomePage />} />
        <Route path={PATHS.catalog} element={<CatalogPage />} />
        <Route path={PATHS.login} element={<LoginPage />} />
        <Route element={<RequireRole roles={[ROLES.client]} />}>
          <Route path={PATHS.clientHome} element={<ClientHomePage />} />
        </Route>
        <Route element={<RequireRole roles={[ROLES.librarian]} />}>
          <Route path={PATHS.librarianHome} element={<LibrarianHomePage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}
