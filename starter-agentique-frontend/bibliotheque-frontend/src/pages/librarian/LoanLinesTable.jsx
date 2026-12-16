// Tableau des lignes d'emprunt (un exemplaire d'un emprunt) avec filtre de
// statut et saisie du retour.
//
// Pourquoi une ligne par exemplaire : un emprunt peut regrouper plusieurs
// exemplaires, chacun rendu à sa date (décision du 2026-12-15).
// Pourquoi la date de retour est préremplie à aujourd'hui mais modifiable :
// c'est le cas courant, mais un retour constaté plus tard doit pouvoir être
// daté du jour réel. L'API refuse une date future ou antérieure au prêt.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchLoans, returnLoanLine } from '../../api/loansApi.js';
import { ErrorMessage } from '../../components/ErrorMessage.jsx';
import { LoadError } from '../../components/LoadError.jsx';
import { fieldA11y, FieldError, fieldErrorsOf } from '../../components/FormField.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { librarianClientPath } from '../../paths.js';
import { formatDate, todayIso } from '../../utils/dates.js';

function ReturnForm({ line, onReturned }) {
  const [returnDate, setReturnDate] = useState(todayIso());
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const id = `return-${line.loanId}-${line.copyId}`;
  const fieldError = fieldErrorsOf(error).returnDate;

  async function handleSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await returnLoanLine(line.loanId, line.copyId, returnDate);
      onReturned();
    } catch (caught) {
      setError(caught);
      setPending(false);
    }
  }

  return (
    <form className="inline-form" onSubmit={handleSubmit} noValidate>
      <label htmlFor={id}>Date de retour</label>
      <input id={id} type="date" value={returnDate} max={todayIso()} onChange={(event) => setReturnDate(event.target.value)}
        {...fieldA11y(id, fieldError)} />
      <button type="submit" disabled={pending}>
        Enregistrer le retour de « {line.title} »
      </button>
      <FieldError id={id} error={fieldError} />
      {error && !fieldError && <ErrorMessage>{error.message}</ErrorMessage>}
    </form>
  );
}

export function LoanLinesTable({ clientId, showClient = false }) {
  const [criteria, setCriteria] = useState({ status: 'open', page: 1 });
  const loans = useApiData(
    (signal) => fetchLoans({ ...criteria, clientId }, { signal }),
    [criteria.status, criteria.page, clientId],
  );

  return (
    <>
      <div className="form-field">
        <label htmlFor={`loan-status-${clientId ?? 'all'}`}>Afficher</label>
        <select
          id={`loan-status-${clientId ?? 'all'}`}
          value={criteria.status}
          onChange={(event) => setCriteria({ status: event.target.value, page: 1 })}
        >
          <option value="open">Emprunts en cours</option>
          <option value="closed">Emprunts rendus</option>
          <option value="">Tous les emprunts</option>
        </select>
      </div>
      {loans.status === 'error' && <LoadError error={loans.error} onRetry={loans.reload} />}
      {loans.status === 'loading' && !loans.data && <p role="status">Chargement des emprunts…</p>}
      {loans.data && loans.data.total === 0 && <p role="status">Aucun emprunt.</p>}
      {loans.data && loans.data.total > 0 && (
        <>
          <table className="data-table">
            <caption>{loans.data.total} ligne(s) d'emprunt</caption>
            <thead>
              <tr>
                <th scope="col">Emprunt</th>
                {showClient && <th scope="col">Client</th>}
                <th scope="col">Livre</th>
                <th scope="col">Exemplaire</th>
                <th scope="col">Prêté le</th>
                <th scope="col">Retour</th>
              </tr>
            </thead>
            <tbody>
              {loans.data.items.map((line) => (
                <tr key={`${line.loanId}-${line.copyId}`}>
                  <td>{line.number}</td>
                  {showClient && (
                    <td>
                      <Link to={librarianClientPath(line.client.id)}>
                        {line.client.lastName} {line.client.firstName}
                      </Link>
                    </td>
                  )}
                  <td>{line.title}</td>
                  <td>n° {line.copyNumber}</td>
                  <td>{formatDate(line.loanDate)}</td>
                  <td>
                    {line.returnDate ? `Rendu le ${formatDate(line.returnDate)}` : <ReturnForm line={line} onReturned={loans.reload} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination
            page={loans.data.page}
            pageSize={loans.data.pageSize}
            total={loans.data.total}
            onPageChange={(page) => setCriteria((current) => ({ ...current, page }))}
          />
        </>
      )}
    </>
  );
}
