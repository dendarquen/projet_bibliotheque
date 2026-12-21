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
import { AuthorDetailPage } from './pages/AuthorDetailPage.jsx';
import { BookDetailPage } from './pages/BookDetailPage.jsx';
import { CatalogPage } from './pages/CatalogPage.jsx';
import { ChangePasswordPage } from './pages/ChangePasswordPage.jsx';
import { MfaSetupPage } from './pages/MfaSetupPage.jsx';
import { ClientHomePage } from './pages/ClientHomePage.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { BookFormPage } from './pages/librarian/BookFormPage.jsx';
import { ClientFormPage } from './pages/librarian/ClientFormPage.jsx';
import { ManageClientsPage } from './pages/librarian/ManageClientsPage.jsx';
import { ManageLoansPage } from './pages/librarian/ManageLoansPage.jsx';
import { NewLoanPage } from './pages/librarian/NewLoanPage.jsx';
import { LibrarianHomePage } from './pages/librarian/LibrarianHomePage.jsx';
import { ManageAuthorsPage } from './pages/librarian/ManageAuthorsPage.jsx';
import { ManageBooksPage } from './pages/librarian/ManageBooksPage.jsx';
import { ManageCategoriesPage } from './pages/librarian/ManageCategoriesPage.jsx';
import { ManageWishlistsPage } from './pages/librarian/ManageWishlistsPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { MyRecommendationsPage } from './pages/MyRecommendationsPage.jsx';
import { MyWishlistPage } from './pages/MyWishlistPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { PATHS } from './paths.js';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path={PATHS.home} element={<HomePage />} />
        <Route path={PATHS.catalog} element={<CatalogPage />} />
        <Route path={`${PATHS.catalog}/:isbn`} element={<BookDetailPage />} />
        <Route path={`${PATHS.catalog}/auteurs/:id`} element={<AuthorDetailPage />} />
        <Route path={PATHS.login} element={<LoginPage />} />
        {/* Hors des gardes de rôle : la page vérifie elle-même la session. */}
        <Route path={PATHS.changePassword} element={<ChangePasswordPage />} />
        <Route path={PATHS.mfaSetup} element={<MfaSetupPage />} />
        <Route element={<RequireRole roles={[ROLES.client]} />}>
          <Route path={PATHS.clientHome} element={<ClientHomePage />} />
          <Route path={PATHS.clientRecommendations} element={<MyRecommendationsPage />} />
          <Route path={PATHS.clientWishlist} element={<MyWishlistPage />} />
        </Route>
        <Route element={<RequireRole roles={[ROLES.librarian]} />}>
          <Route path={PATHS.librarianHome} element={<LibrarianHomePage />} />
          <Route path={PATHS.librarianBooks} element={<ManageBooksPage />} />
          {/* Chemin fixe « nouveau » prioritaire sur « :isbn » (react-router
              classe les segments statiques avant les paramètres). */}
          <Route path={PATHS.librarianNewBook} element={<BookFormPage />} />
          <Route path={`${PATHS.librarianBooks}/:isbn`} element={<BookFormPage />} />
          <Route path={PATHS.librarianAuthors} element={<ManageAuthorsPage />} />
          <Route path={PATHS.librarianCategories} element={<ManageCategoriesPage />} />
          <Route path={PATHS.librarianClients} element={<ManageClientsPage />} />
          <Route path={PATHS.librarianNewClient} element={<ClientFormPage />} />
          <Route path={`${PATHS.librarianClients}/:id`} element={<ClientFormPage />} />
          <Route path={PATHS.librarianLoans} element={<ManageLoansPage />} />
          <Route path={PATHS.librarianNewLoan} element={<NewLoanPage />} />
          <Route path={PATHS.librarianWishlists} element={<ManageWishlistsPage />} />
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
