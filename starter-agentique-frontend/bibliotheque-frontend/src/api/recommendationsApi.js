// Appels des recommandations IA du client connecté (contrat : Recommandations).
//
// Pourquoi aucun identifiant de client : l'API identifie le client par sa
// session ; elle refuse même tout paramètre (AB4).

import { http } from './httpClient.js';

export const HISTORY_PAGE_SIZE = 5;
// Pourquoi un délai plus long que le délai par défaut (10 s) : la demande
// attend la réponse de l'IA, bornée côté serveur (OPENAI_TIMEOUT_MS, 60 s au
// plus) ; l'écran ne doit pas abandonner avant que le serveur ait répondu.
const REQUEST_TIMEOUT_MS = 65_000;

export const fetchQuota = (options) => http.get('/me/recommendations/quota', options);

// Corps absent : le contrat demande un corps vide.
export const requestRecommendations = () =>
  http.post('/me/recommendations', undefined, { timeoutMs: REQUEST_TIMEOUT_MS });

export const fetchRecommendationHistory = ({ page = 1 } = {}, options) =>
  http.get(`/me/recommendations?page=${page}&pageSize=${HISTORY_PAGE_SIZE}`, options);
