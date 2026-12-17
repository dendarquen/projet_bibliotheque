// Liste des clients pour le bibliothécaire : recherche et pagination.
//
// Pourquoi la recherche accepte un numéro national complet : l'API le compare
// par empreinte, sans déchiffrer ; un fragment de numéro ne trouve rien (il
// n'y a pas de recherche « contient » sur une donnée chiffrée).
// Aucune colonne « numéro national » : l'API ne le renvoie jamais en liste.

import { Link, useSearchParams } from 'react-router-dom';
import { fetchClients } from '../../api/clientsApi.js';
import { LoadError } from '../../components/LoadError.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { librarianClientPath, PATHS } from '../../paths.js';

export function ManageClientsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get('q') ?? '';
  const pageParam = Number(searchParams.get('page'));
  const page = Number.isInteger(pageParam) && pageParam >= 1 ? pageParam : 1;
  const clients = useApiData((signal) => fetchClients({ q, page }, { signal }), [q, page]);

  function search(event) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    setSearchParams(text ? { q: text } : {});
  }

  return (
    <section>
      <h1>Clients</h1>
      <p>
        {/* « button-link » : présentation de bouton pour l'action principale de la page (style seulement). */}
        <Link to={PATHS.librarianNewClient} className="button-link">Inscrire un client</Link>
      </p>
      <form className="catalog-search" role="search" onSubmit={search} key={q}>
        <label htmlFor="clients-q">Nom, e-mail ou numéro de Registre National complet</label>
        <input id="clients-q" name="q" type="search" maxLength={100} defaultValue={q} autoComplete="off" />
        <button type="submit">Rechercher</button>
      </form>
      {clients.status === 'error' && <LoadError error={clients.error} onRetry={clients.reload} />}
      {clients.status === 'loading' && !clients.data && <p role="status">Chargement des clients…</p>}
      {clients.data && (
        <>
          <table className="data-table">
            <caption>{clients.data.total} client(s)</caption>
            <thead>
              <tr>
                <th scope="col">Nom</th>
                <th scope="col">E-mail</th>
                <th scope="col">Commune</th>
              </tr>
            </thead>
            <tbody>
              {clients.data.items.map((client) => (
                <tr key={client.id}>
                  <td>
                    <Link to={librarianClientPath(client.id)}>
                      {client.lastName} {client.firstName}
                    </Link>
                  </td>
                  <td>{client.email}</td>
                  <td>{client.city}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination
            page={clients.data.page}
            pageSize={clients.data.pageSize}
            total={clients.data.total}
            onPageChange={(next) => setSearchParams({ ...(q && { q }), page: String(next) })}
          />
        </>
      )}
    </section>
  );
}
