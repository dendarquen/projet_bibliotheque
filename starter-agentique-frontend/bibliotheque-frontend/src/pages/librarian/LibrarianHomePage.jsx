// Accueil de l'espace bibliothécaire (protégé par RequireRole).
//
// Comment : en haut, les actions du comptoir (prêter, enregistrer un retour,
// inscrire, ajouter un livre) ; dessous, les rubriques, chacune avec une
// phrase qui dit ce qu'on y fait.
// Pourquoi : les tâches les plus fréquentes sont à un clic dès l'arrivée ; la
// description évite de deviner dans quelle rubrique se trouve une action.

import { Link } from 'react-router-dom';
import { PATHS } from '../../paths.js';

const QUICK_ACTIONS = [
  { to: PATHS.librarianNewLoan, label: 'Prêter un livre' },
  // Les retours se font dans la liste des emprunts en cours (une ligne = un exemplaire).
  { to: PATHS.librarianLoans, label: 'Enregistrer un retour' },
  { to: PATHS.librarianNewClient, label: 'Inscrire un client' },
  { to: PATHS.librarianNewBook, label: 'Ajouter un livre' },
];

const SECTIONS = [
  { to: PATHS.librarianLoans, label: 'Emprunts et retours', description: 'Emprunts en cours ou terminés, retours.' },
  { to: PATHS.librarianClients, label: 'Clients', description: 'Rechercher, inscrire, consulter une fiche.' },
  { to: PATHS.librarianBooks, label: 'Livres et exemplaires', description: 'Catalogue, exemplaires, retrait.' },
  { to: PATHS.librarianAuthors, label: 'Auteurs', description: "Noms et styles d'écriture." },
  { to: PATHS.librarianCategories, label: 'Catégories', description: 'Classement des livres.' },
  { to: PATHS.librarianWishlists, label: 'Listes de souhaits', description: 'Livres souhaités par les clients, par date.' },
  { to: PATHS.changePassword, label: 'Mon mot de passe', description: 'Changer le mot de passe de votre compte.' },
  { to: PATHS.mfaSetup, label: 'Double authentification', description: "Voir l'état du second facteur de connexion." },
];

export function LibrarianHomePage() {
  return (
    <section>
      <h1>Gestion</h1>

      <section aria-labelledby="quick-actions-title" className="quick-actions">
        <h2 id="quick-actions-title">Actions rapides</h2>
        <ul>
          {QUICK_ACTIONS.map((action) => (
            <li key={action.label}>
              <Link to={action.to} className="button-link">
                {action.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="sections-title">
        <h2 id="sections-title">Rubriques</h2>
        <ul className="link-list">
          {SECTIONS.map((section, index) => (
            <li key={section.to}>
              {/* Nom du lien = la rubrique seule ; la phrase est lue en complément
                  (aria-describedby) : les listes de liens restent courtes à l'écoute. */}
              <Link
                to={section.to}
                aria-labelledby={`section-${index}-title`}
                aria-describedby={`section-${index}-description`}
              >
                <span className="link-text">
                  <span id={`section-${index}-title`} className="link-title">{section.label}</span>
                  <span id={`section-${index}-description`} className="link-description">{section.description}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}
