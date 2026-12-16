// Client HTTP unique de l'application : tous les appels réseau passent ici.
//
// Pourquoi un seul point d'entrée (docs/rules/architecture.md) : cookies,
// délai maximal, format d'erreur et réaction à une session expirée sont gérés
// une fois, de la même façon pour chaque écran ; aucun composant n'appelle
// fetch directement.

const DEFAULT_TIMEOUT_MS = 10_000;

// Codes propres au navigateur, absents du contrat d'API car le serveur ne les
// renvoie jamais : ils décrivent un échec AVANT d'avoir une réponse exploitable.
export const CLIENT_ERROR_CODES = Object.freeze({
  NETWORK_ERROR: 'NETWORK_ERROR',
  TIMEOUT: 'TIMEOUT',
  INVALID_RESPONSE: 'INVALID_RESPONSE',
});

const GENERIC_MESSAGES = {
  NETWORK_ERROR: 'Le serveur est injoignable. Vérifiez votre connexion puis réessayez.',
  TIMEOUT: 'Le serveur met trop de temps à répondre. Réessayez dans un instant.',
  INVALID_RESPONSE: 'Réponse inattendue du serveur. Réessayez plus tard.',
  INTERNAL_ERROR: 'Une erreur inattendue est survenue.',
};

// Erreur typée : les écrans décident quoi afficher d'après `code` (celui du
// contrat d'API, ex. QUOTA_EXCEEDED), jamais d'après le texte.
// `details` : champs supplémentaires prévus par le contrat pour un code
// précis (ex. nextAvailableAt avec QUOTA_EXCEEDED), conservés tels quels.
export class ApiError extends Error {
  constructor({ status, code, message, fields, ...details }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.details = details;
  }
}

// Pourquoi exiger un chemin relatif (« /api ») : l'interface et l'API doivent
// partager la même origine pour que le cookie SameSite=Strict soit envoyé, et
// une valeur publique (VITE_*) mal renseignée ne doit pas pouvoir rediriger les
// requêtes, cookies compris, vers un autre site.
export function resolveBaseUrl(value) {
  const base = value || '/api';
  if (!base.startsWith('/') || base.startsWith('//')) {
    throw new Error('VITE_API_BASE_URL doit être un chemin relatif, par exemple /api.');
  }
  return base.replace(/\/+$/, '');
}

const API_BASE_URL = resolveBaseUrl(import.meta.env.VITE_API_BASE_URL);

// Réaction globale à un 401 (session absente ou expirée). Pourquoi un point
// d'accroche : le contexte d'authentification (jalon 3) y branchera le retour à
// la page de connexion, sans que chaque écran ait à le gérer.
let onUnauthenticated = () => {};
export function setUnauthenticatedHandler(handler) {
  onUnauthenticated = typeof handler === 'function' ? handler : () => {};
}

function isContractError(body) {
  return typeof body?.error?.code === 'string' && typeof body.error.message === 'string';
}

async function readJson(response) {
  const text = await response.text();
  if (text === '') return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// Transforme une réponse HTTP en données ou en ApiError.
async function handleResponse(response) {
  if (response.status === 204) return null;
  const body = await readJson(response);

  if (!response.ok) {
    if (response.status === 401) onUnauthenticated();
    // Pourquoi un message générique si le format n'est pas celui du contrat :
    // une page d'erreur d'un proxy ou une trace technique ne doit jamais être
    // affichée telle quelle à l'utilisateur.
    if (isContractError(body)) {
      throw new ApiError({ status: response.status, ...body.error });
    }
    throw new ApiError({
      status: response.status,
      code: 'INTERNAL_ERROR',
      message: GENERIC_MESSAGES.INTERNAL_ERROR,
    });
  }

  if (body === undefined) {
    throw new ApiError({
      status: response.status,
      code: CLIENT_ERROR_CODES.INVALID_RESPONSE,
      message: GENERIC_MESSAGES.INVALID_RESPONSE,
    });
  }
  return body;
}

function clientError(code) {
  return new ApiError({ status: 0, code, message: GENERIC_MESSAGES[code] });
}

// Requête générique. `signal` permet à un écran d'annuler une requête devenue
// inutile (changement de page) ; cette annulation volontaire est propagée telle
// quelle (AbortError) pour ne pas s'afficher comme une erreur.
export async function request(path, { method = 'GET', body, signal, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  if (!path.startsWith('/')) throw new Error(`Chemin d'API invalide : ${path}`);

  // Pourquoi un délai : sans lui, une API bloquée laisserait l'écran en
  // chargement indéfiniment.
  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), timeoutMs);
  const combinedSignal = signal ? AbortSignal.any([signal, timeoutController.signal]) : timeoutController.signal;

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      // Pourquoi « include » (contrat d'API) : le cookie de session HttpOnly est
      // joint par le navigateur ; le code JavaScript ne le voit ni ne le stocke.
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: combinedSignal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timeoutController.signal.aborted) throw clientError(CLIENT_ERROR_CODES.TIMEOUT);
    throw clientError(CLIENT_ERROR_CODES.NETWORK_ERROR);
  } finally {
    clearTimeout(timer);
  }

  return handleResponse(response);
}

// Raccourcis par méthode, pour des modules d'API lisibles (booksApi, loansApi…).
export const http = Object.freeze({
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
});
