// Espace client (protégé par RequireRole) : ses emprunts, en cours et passés.
//
// Pourquoi aucun identifiant dans la requête : l'API identifie le client par
// sa session (GET /api/me/loans) ; l'écran ne peut donc demander que les
// emprunts de la personne connectée, même si on modifie l'adresse (AB1).

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchMyLoans } from '../api/loansApi.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { LoadError } from '../components/LoadError.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { useApiData } from '../hooks/useApiData.js';
import { PATHS } from '../paths.js';
import { formatDate } from '../utils/dates.js';

export function ClientHomePage() {
  const { user } = useAuth();
  const [criteria, setCriteria] = useState({ status: 'open', page: 1 });
  const loans = useApiData((signal) => fetchMyLoans(criteria, { signal }), [criteria.status, criteria.page]);

  return (
    <section>
      <h1>Mon espace</h1>
      <p>Bonjour {user.firstName ?? ''}.</p>
      <p>
        Parcourir le <Link to={PATHS.catalog}>catalogue</Link>, demander des{' '}
        <Link to={PATHS.clientRecommendations}>recommandations de lecture</Link> ou composer{' '}
        <Link to={PATHS.clientWishlist}>ma liste de souhaits</Link>.
      </p>
      <p>
        <Link to={PATHS.changePassword}>Changer mon mot de passe</Link>
      </p>

      <h2>Mes emprunts</h2>
      <div className="form-field">
        <label htmlFor="my-loans-status">Afficher</label>
        <select id="my-loans-status" value={criteria.status} onChange={(event) => setCriteria({ status: event.target.value, page: 1 })}>
          <option value="open">En cours</option>
          <option value="closed">Rendus</option>
          <option value="">Tous</option>
        </select>
      </div>
      {loans.status === 'error' && <LoadError error={loans.error} onRetry={loans.reload} />}
      {loans.status === 'loading' && !loans.data && <p role="status">Chargement de vos emprunts…</p>}
      {loans.data && loans.data.total === 0 && <p role="status">Aucun emprunt.</p>}
      {loans.data && loans.data.total > 0 && (
        <>
          <table className="data-table">
            <caption>{loans.data.total} emprunt(s)</caption>
            <thead>
              <tr>
                <th scope="col">Livre</th>
                <th scope="col">Catégorie</th>
                <th scope="col">Emprunté le</th>
                <th scope="col">Retour</th>
              </tr>
            </thead>
            <tbody>
              {loans.data.items.map((loan) => (
                <tr key={`${loan.id}-${loan.copyNumber}-${loan.isbn}`}>
                  <td>{loan.title}</td>
                  <td>{loan.category}</td>
                  <td>{formatDate(loan.loanDate)}</td>
                  <td>{loan.returnDate ? `Rendu le ${formatDate(loan.returnDate)}` : 'En cours'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={loans.data.page} pageSize={loans.data.pageSize} total={loans.data.total}
            onPageChange={(page) => setCriteria((current) => ({ ...current, page }))} />
        </>
      )}
    </section>
  );
}
