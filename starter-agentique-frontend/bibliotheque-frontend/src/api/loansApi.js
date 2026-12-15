// Appels des emprunts : gestion par le bibliothécaire, consultation par le client.
//
// Pourquoi /me/loans ne prend aucun identifiant de client : l'API le tire de
// la session ; un client ne peut pas demander les emprunts d'un autre (AB1).

import { http } from './httpClient.js';

export const LOANS_PAGE_SIZE = 20;

function listQuery({ status, clientId, page = 1, pageSize = LOANS_PAGE_SIZE }) {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (clientId) params.set('clientId', clientId);
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  return params.toString();
}

export const fetchLoans = (criteria = {}, options) => http.get(`/loans?${listQuery(criteria)}`, options);
export const createLoan = (loan) => http.post('/loans', loan);
export const returnLoanLine = (loanId, copyId, returnDate) =>
  http.patch(`/loans/${encodeURIComponent(loanId)}/copies/${encodeURIComponent(copyId)}/return`, { returnDate });

export const fetchMyLoans = ({ status, page } = {}, options) =>
  http.get(`/me/loans?${listQuery({ status, page })}`, options);
