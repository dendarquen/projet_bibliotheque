// Emprunts de tous les clients : consultation et retours (bibliothécaire).

import { Link } from 'react-router-dom';
import { PATHS } from '../../paths.js';
import { LoanLinesTable } from './LoanLinesTable.jsx';

export function ManageLoansPage() {
  return (
    <section>
      <h1>Emprunts et retours</h1>
      <p>
        <Link to={PATHS.librarianNewLoan}>Enregistrer un emprunt</Link>
      </p>
      <LoanLinesTable showClient />
    </section>
  );
}
