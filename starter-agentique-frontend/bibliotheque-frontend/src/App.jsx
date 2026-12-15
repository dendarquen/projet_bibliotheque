// Routage de l'application.
//
// Pourquoi un routeur côté navigateur (react-router-dom, ADR-001) : chaque
// écran a une URL propre (favoris, bouton Précédent) sans recharger la page ni
// la session. La route « * » attrape toute adresse inconnue pour afficher une
// page claire plutôt qu'un écran vide.
// L'Error Boundary global (T4) et les routes protégées par rôle (jalon 3)
// s'ajouteront ici.

import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout.jsx';
import { CatalogPage } from './pages/CatalogPage.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { PATHS } from './paths.js';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path={PATHS.home} element={<HomePage />} />
          <Route path={PATHS.catalog} element={<CatalogPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
