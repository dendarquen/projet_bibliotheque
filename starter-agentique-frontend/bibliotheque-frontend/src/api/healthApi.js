// Route publique GET /api/health du contrat d'API.
// Pourquoi l'appeler depuis l'interface : c'est le moyen le plus simple de
// vérifier que le proxy /api relie bien le frontend au backend (validation du
// jalon 1), sans session ni donnée personnelle.

import { http } from './httpClient.js';

export function fetchHealth(options) {
  return http.get('/health', options);
}
