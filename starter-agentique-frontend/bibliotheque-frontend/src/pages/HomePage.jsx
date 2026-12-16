// Page d'accueil provisoire du jalon 1.
// Pourquoi afficher l'état de l'API : c'est la vérification visible que la
// chaîne navigateur → proxy Vite → backend fonctionne, avant tout écran
// fonctionnel (validation commune du jalon 1).

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchHealth } from '../api/healthApi.js';
import { PATHS } from '../paths.js';

export function HomePage() {
  const [apiStatus, setApiStatus] = useState('loading');

  useEffect(() => {
    // Pourquoi annuler au démontage : si l'utilisateur quitte la page avant la
    // réponse, on ne met pas à jour un composant qui n'existe plus.
    const controller = new AbortController();
    fetchHealth({ signal: controller.signal })
      .then((body) => setApiStatus(body.status === 'ok' ? 'ok' : 'error'))
      .catch((error) => {
        if (error.name !== 'AbortError') setApiStatus('error');
      });
    return () => controller.abort();
  }, []);

  // « home-page » et « button-link » : présentation seulement (global.css).
  return (
    <section className="home-page">
      <h1>Bienvenue à la bibliothèque</h1>
      {/* Pourquoi role="status" : un lecteur d'écran annonce le changement
          d'état sans que l'utilisateur ait à chercher l'information. */}
      <p role="status">
        {apiStatus === 'loading' && 'Connexion au service en cours…'}
        {apiStatus === 'ok' && 'Le service est disponible.'}
        {apiStatus === 'error' && 'Le service est momentanément indisponible.'}
      </p>
      <p>
        <Link to={PATHS.catalog} className="button-link">Consulter le catalogue</Link>
      </p>
    </section>
  );
}
