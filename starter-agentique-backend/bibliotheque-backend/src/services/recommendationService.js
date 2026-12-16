// Recommandations d'emprunts par IA (F6) : quota, appel à l'IA, historique.
//
// Déroulement d'une demande (décisions du 2026-12-16, ADR-003) :
//   1. transaction courte : verrou sur la fiche du client, contrôle de
//      l'historique (422) et du quota (429), puis ENREGISTREMENT de la demande
//      (décompte) avec lecture du contexte ;
//   2. appel à l'IA HORS transaction ;
//   3. enregistrement des livres retenus (Associer).
// Pourquoi l'IA hors transaction : un appel de plusieurs secondes ne doit pas
// garder une connexion et un verrou ouverts (les autres demandes attendraient).
// Pourquoi décompter AVANT l'appel, même s'il échoue ensuite : un échec
// provoqué ne doit pas permettre de dépasser 3 appels payants (décision du
// 2026-12-16). Une réponse sans aucun livre valide est traitée comme un échec.

import { withTransaction, getPool } from '../db/pool.js';
import { AppError } from '../errors.js';
import { normalizeIsbn } from '../domain/isbn.js';
import { AiUnavailableError, MAX_RECOMMENDATIONS } from '../integrations/openaiClient.js';
import {
  countSuggestions,
  findBooksDetails,
  findCandidates,
  findLoanHistory,
  findQuotaWindow,
  findSuggestionsPage,
  insertSuggestedBooks,
  insertSuggestion,
  lockClient,
  QUOTA_LIMIT,
} from '../repositories/recommendationRepository.js';

const aiUnavailable = () =>
  new AppError(503, 'AI_UNAVAILABLE', 'Le service de recommandation est momentanément indisponible. Réessayez plus tard.');
const noHistory = () =>
  new AppError(422, 'NO_LOAN_HISTORY', 'Les recommandations se basent sur vos emprunts : empruntez d\'abord un livre.');
const quotaExceeded = (nextAvailableAt) =>
  new AppError(
    429,
    'QUOTA_EXCEEDED',
    `Vous avez atteint la limite de ${QUOTA_LIMIT} demandes sur 24 heures. Merci de patienter.`,
    undefined,
    { nextAvailableAt: toIso(nextAvailableAt) },
  );

function toIso(value) {
  return value ? new Date(value).toISOString() : null;
}

// Format du contrat : nextAvailableAt n'a de valeur que si le quota est épuisé.
function toQuota({ used, next_available_at: nextAvailableAt }) {
  const remaining = Math.max(QUOTA_LIMIT - used, 0);
  return { used, remaining, limit: QUOTA_LIMIT, nextAvailableAt: remaining === 0 ? toIso(nextAvailableAt) : null };
}

const toBook = (row) => ({
  isbn: row.isbn,
  title: row.title,
  category: row.category,
  authors: row.authors,
  available: row.available,
});

// `clientId` vient TOUJOURS de la session (AB1, AB4).
export async function getQuota(clientId) {
  return toQuota(await findQuotaWindow(getPool(), clientId));
}

// Garde, dans l'ordre proposé par l'IA, les ISBN qui figurent parmi les
// candidats envoyés ; sans doublon ; 10 au plus. Pourquoi : un ISBN inventé ou
// hors liste (déjà lu, retiré, inexistant) ne doit jamais être proposé (AB7).
export function keepCandidates(recommendations, candidateIsbns) {
  const allowed = new Set(candidateIsbns);
  const kept = new Map();
  for (const { isbn, reason } of recommendations) {
    const normalized = normalizeIsbn(isbn);
    if (allowed.has(normalized) && !kept.has(normalized)) kept.set(normalized, reason);
    if (kept.size === MAX_RECOMMENDATIONS) break;
  }
  return kept;
}

// `recommender` : recommandeur réel ou simulé (src/integrations/openaiClient.js).
// `log` : journal de la requête ; n'y écrire ni prompt, ni réponse, ni identité.
export function createRecommendationService({ recommender }) {
  async function reserve(clientId) {
    return withTransaction(async (db) => {
      if (!(await lockClient(db, clientId))) throw new AppError(404, 'NOT_FOUND', 'Client introuvable.');
      const history = await findLoanHistory(db, clientId);
      // Sans historique : pas d'appel à l'IA, donc pas de décompte (ADR-003).
      if (history.length === 0) throw noHistory();
      const window = await findQuotaWindow(db, clientId);
      if (window.used >= QUOTA_LIMIT) throw quotaExceeded(window.next_available_at);
      const candidates = await findCandidates(db, clientId);
      // Rien à proposer (tout le catalogue déjà lu) : aucun appel payant, rien
      // de décompté ; le client voit « service indisponible ».
      if (candidates.length === 0) return { candidates };
      const suggestion = await insertSuggestion(db, { clientId, attempt: window.used + 1 });
      return { history, candidates, suggestion };
    });
  }

  async function request(clientId, { log } = {}) {
    // Service volontairement éteint (pas de clé) : refus AVANT tout décompte.
    if (!recommender.enabled) {
      log?.warn({ event: 'ai_unavailable', reason: 'disabled' });
      throw aiUnavailable();
    }
    const { history, candidates, suggestion } = await reserve(clientId);
    if (!suggestion) {
      log?.warn({ event: 'ai_unavailable', reason: 'no_candidates' });
      throw aiUnavailable();
    }

    // Contexte transmis à l'IA : titres, catégories et ISBN, RIEN d'autre
    // (ni nom, ni e-mail, ni identifiant du client ou de la suggestion).
    const context = {
      history: history.map(({ title, category }) => ({ title, category })),
      candidates: candidates.map(({ isbn, title, category }) => ({ isbn, title, category })),
    };
    let recommendations;
    try {
      recommendations = await recommender.recommend(context);
    } catch (error) {
      // La demande reste décomptée (décision du 2026-12-16) ; seule la
      // catégorie d'échec est journalisée.
      log?.warn({ event: 'ai_unavailable', reason: error instanceof AiUnavailableError ? error.reason : 'unexpected' });
      throw aiUnavailable();
    }

    const kept = keepCandidates(recommendations, candidates.map((candidate) => candidate.isbn));
    if (kept.size === 0) {
      log?.warn({ event: 'ai_unavailable', reason: 'no_valid_isbn' });
      throw aiUnavailable();
    }
    const saved = await insertSuggestedBooks(getPool(), { suggestionId: suggestion.id_suggestion, isbns: [...kept.keys()] });
    // Tous les livres retenus supprimés entre-temps : même traitement qu'une
    // réponse sans livre valide.
    if (saved.length === 0) throw aiUnavailable();
    const details = new Map((await findBooksDetails(saved)).map((row) => [row.isbn, row]));
    log?.info({ event: 'recommendation_created', books: saved.length, attempt: suggestion.nombre_demande_suggestion });

    return {
      suggestion: {
        id: suggestion.id_suggestion,
        createdAt: toIso(suggestion.date_heure),
        attempt: suggestion.nombre_demande_suggestion,
        // attempt = nombre de demandes dans la fenêtre, celle-ci comprise.
        remaining: QUOTA_LIMIT - suggestion.nombre_demande_suggestion,
        // Ordre de l'IA conservé ; la justification n'est pas stockée (Associer
        // ne la prévoit pas) : elle n'existe que dans cette réponse.
        books: [...kept.keys()]
          .filter((isbn) => details.has(isbn))
          .map((isbn) => ({ ...toBook(details.get(isbn)), reason: kept.get(isbn) })),
      },
    };
  }

  async function history(clientId, { page, pageSize }) {
    const [total, rows] = await Promise.all([
      countSuggestions(clientId),
      findSuggestionsPage(clientId, { limit: pageSize, offset: (page - 1) * pageSize }),
    ]);
    const details = new Map((await findBooksDetails([...new Set(rows.flatMap((row) => row.isbns))])).map((row) => [row.isbn, row]));
    return {
      items: rows.map((row) => ({
        id: row.id_suggestion,
        createdAt: toIso(row.date_heure),
        attempt: row.nombre_demande_suggestion,
        // Liste vide : demande décomptée mais IA en échec ce jour-là.
        books: row.isbns.filter((isbn) => details.has(isbn)).map((isbn) => toBook(details.get(isbn))),
      })),
      page,
      pageSize,
      total,
    };
  }

  return { getQuota, request, history };
}
