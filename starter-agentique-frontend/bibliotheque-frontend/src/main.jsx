// Point d'entrée : monte l'application dans la page hôte (index.html).
// Pourquoi StrictMode : en développement, React exécute deux fois certains
// effets pour révéler tôt ceux qui ne sont pas annulés proprement (requêtes
// réseau non interrompues, par exemple).

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { installGlobalErrorReporting } from './api/errorReporter.js';
import { App } from './App.jsx';
import './styles/global.css';

// Erreurs hors rendu (événements, promesses) : signalées à l'API (F7).
installGlobalErrorReporting();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
