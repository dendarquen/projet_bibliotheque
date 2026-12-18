// Liste des clients pour le bibliothécaire : recherche et pagination.
//
// Pourquoi la recherche accepte un numéro national complet : l'API le compare
// par empreinte, sans déchiffrer ; un fragment de numéro ne trouve rien (il
// n'y a pas de recherche « contient » sur une donnée chiffrée).
// Aucune colonne « numéro national » : l'API ne le renvoie jamais en liste.
// Recherche pendant la frappe (SearchField, URL remplacée et non empilée) ;
// liste vide : le message propose d'effacer la recherche ou d'inscrire.
// Pourquoi un numéro de Registre National cherché reste HORS de l'adresse
// (décision du 2026-12-18) : l'adresse est gardée dans l'historique du
// navigateur, les favoris et les journaux ; docs/rules/security.md y interdit
// toute donnée sensible. Ce texte vit donc seulement dans la mémoire de la
// page ; un nom ou un e-mail reste dans l'adresse (retour à la liste filtrée).

import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchClients } from '../../api/clientsApi.js';
import { LoadError } from '../../components/LoadError.jsx';
import { Pagination } from '../../components/Pagination.jsx';
import { SearchField } from '../../components/SearchField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { librarianClientPath, PATHS } from '../../paths.js';

// Vrai pour une recherche qui ressemble à un numéro (des chiffres, aucune
// lettre ni « @ »). Pourquoi si large : mieux vaut garder hors de l'adresse un
// texte inoffensif que laisser passer un numéro mal saisi ou partiel.
function isNumberLike(text) {
  return /\d/.test(text) && !/[\p{L}@]/u.test(text);
}

export function ManageClientsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  // Recherche « numéro » : en mémoire seulement (perdue en quittant la page).
  const [privateQuery, setPrivateQuery] = useState(null);
  const urlQuery = searchParams.get('q') ?? '';
  const q = privateQuery ?? urlQuery;
  const pageParam = Number(searchParams.get('page'));
  const page = Number.isInteger(pageParam) && pageParam >= 1 ? pageParam : 1;
  const clients = useApiData((signal) => fetchClients({ q, page }, { signal }), [q, page]);

  // Pendant la frappe, l'adresse est remplacée ; une recherche voulue
  // (Entrée, Effacer, bouton) devient une étape de l'historique.
  function search(text, { commit = true } = {}) {
    if (isNumberLike(text)) {
      setPrivateQuery(text);
      // Adresse sans « q » (ni ancienne page) ; pas d'étape d'historique.
      setSearchParams({}, { replace: true });
      return;
    }
    setPrivateQuery(null);
    setSearchParams(text ? { q: text } : {}, { replace: !commit });
  }

  // Adresse reçue avec un numéro (ancien favori, lien copié) : le texte passe
  // en mémoire et l'adresse est nettoyée sans créer d'étape d'historique.
  useEffect(() => {
    if (isNumberLike(urlQuery)) {
      setPrivateQuery(urlQuery);
      setSearchParams({}, { replace: true });
    }
  }, [urlQuery, setSearchParams]);

  return (
    <section>
      <h1>Clients</h1>
      <p>
        {/* « button-link » : présentation de bouton pour l'action principale de la page (style seulement). */}
        <Link to={PATHS.librarianNewClient} className="button-link">Inscrire un client</Link>
      </p>
      <div className="catalog-search" role="search">
        <SearchField id="clients-q" label="Nom, e-mail ou numéro de Registre National complet" value={q} onSearch={search} />
      </div>
      {clients.status === 'error' && <LoadError error={clients.error} onRetry={clients.reload} />}
      {clients.status === 'loading' && !clients.data && <p role="status">Chargement des clients…</p>}
      {clients.data && clients.data.total === 0 && (
        <div className="empty-state" role="status">
          <p>{q ? `Aucun client ne correspond à « ${q} ».` : 'Aucun client inscrit.'}</p>
          <p className="inline-actions">
            {q && (
              <button type="button" onClick={() => search('')}>
                Afficher tous les clients
              </button>
            )}
            <Link to={PATHS.librarianNewClient}>Inscrire un client</Link>
          </p>
        </div>
      )}
      {clients.data && clients.data.total > 0 && (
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
            onPageChange={(next) => setSearchParams({ ...(urlQuery && !privateQuery && { q: urlQuery }), page: String(next) })}
          />
        </>
      )}
    </section>
  );
}
