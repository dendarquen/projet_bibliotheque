// Emprunts de tous les clients : consultation et retours (bibliothécaire).

import { Link } from 'react-router-dom';
import { PATHS } from '../../paths.js';
import { LoanLinesTable } from './LoanLinesTable.jsx';

export function ManageLoansPage() {
  return (
    <section>
      <h1>Emprunts et retours</h1>
      <p>
        {/* « button-link » : présentation de bouton pour l'action principale de la page (style seulement). */}
        <Link to={PATHS.librarianNewLoan} className="button-link">Enregistrer un emprunt</Link>
      </p>
      <LoanLinesTable showClient />
    </section>
  );
}
