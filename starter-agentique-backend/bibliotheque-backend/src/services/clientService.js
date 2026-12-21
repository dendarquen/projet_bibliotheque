// Règles de gestion des clients (F4, ADR-006).
//
// Comment : le numéro national est chiffré (AES-256-GCM) et accompagné de son
// empreinte HMAC avant tout enregistrement ; il n'est déchiffré que pour
// afficher sa forme masquée dans le détail d'une fiche.
// Pourquoi `fieldCrypto` est passé en paramètre (fabrique) : la clé vient de la
// configuration validée au démarrage ; aucun module ne lit process.env.

import { isPgError, PG_UNIQUE_VIOLATION } from '../db/dbErrors.js';
import { withTransaction } from '../db/pool.js';
import { maskNationalNumber } from '../domain/nationalNumber.js';
import { AppError } from '../errors.js';
import {
  countClients,
  findClientById,
  findClientsPage,
  findDuplicates,
  insertClient,
  insertClientAccount,
  lockClient,
  resetClientPassword,
  updateClient,
} from '../repositories/clientRepository.js';
import { generateTemporaryPassword, hashPassword, TEMPORARY_PASSWORD_VALID_DAYS } from '../security/password.js';

export const clientNotFound = () => new AppError(404, 'NOT_FOUND', 'Client introuvable.');

const DUPLICATE_EMAIL = 'Cette adresse e-mail est déjà utilisée par un autre compte.';
const DUPLICATE_NATIONAL_NUMBER = 'Un client avec ce numéro de Registre National existe déjà.';

export function createClientService({ fieldCrypto }) {
  function toDetail(row) {
    return {
      id: row.id_client,
      lastName: row.nom,
      firstName: row.prenom,
      street: row.rue,
      number: row.numero,
      postalCode: row.code_postal,
      city: row.commune,
      email: row.adresse_mail,
      // Seule forme jamais renvoyée par l'API : masquée (AB17).
      maskedNationalNumber: maskNationalNumber(fieldCrypto.decrypt(row.numero_national_chiffre)),
      createdAt: row.date_creation.toISOString(),
    };
  }

  // Chiffre le numéro s'il est fourni ; sinon, rien (PUT sans numéro).
  function protect(client) {
    if (!client.nationalNumber) return { ...client, nationalNumber: undefined };
    return {
      ...client,
      nationalNumber: undefined,
      encrypted: fieldCrypto.encrypt(client.nationalNumber),
      fingerprint: fieldCrypto.fingerprint(client.nationalNumber),
    };
  }

  async function rejectDuplicates(db, client, exceptClientId) {
    const duplicates = await findDuplicates(db, { email: client.email, fingerprint: client.fingerprint, exceptClientId });
    const fields = {};
    if (duplicates.email_taken) fields.email = DUPLICATE_EMAIL;
    if (duplicates.national_number_taken) fields.nationalNumber = DUPLICATE_NATIONAL_NUMBER;
    if (Object.keys(fields).length > 0) {
      throw new AppError(409, 'CONFLICT', 'Un client ou un compte existe déjà avec ces données.', fields);
    }
  }

  // Course entre deux créations simultanées : la contrainte UNIQUE tranche.
  function translateUnique(error) {
    if (isPgError(error, PG_UNIQUE_VIOLATION)) {
      throw new AppError(409, 'CONFLICT', 'Un client ou un compte existe déjà avec ces données.');
    }
    throw error;
  }

  return {
    async list({ search, nationalNumber, page, pageSize }) {
      const fingerprint = nationalNumber ? fieldCrypto.fingerprint(nationalNumber) : undefined;
      const criteria = { search, fingerprint };
      const [total, rows] = await Promise.all([
        countClients(criteria),
        findClientsPage({ ...criteria, limit: pageSize, offset: (page - 1) * pageSize }),
      ]);
      return {
        items: rows.map((row) => ({
          id: row.id_client,
          lastName: row.nom,
          firstName: row.prenom,
          email: row.adresse_mail,
          city: row.commune,
        })),
        page,
        pageSize,
        total,
      };
    },

    async get(clientId) {
      const row = clientId ? await findClientById(clientId) : undefined;
      if (!row) throw clientNotFound();
      return toDetail(row);
    },

    // Crée la fiche ET le compte de connexion, ensemble ou pas du tout.
    // Pourquoi hacher avant la transaction : Argon2id prend du temps ; inutile
    // de garder des verrous et une connexion pendant ce calcul.
    async create(input) {
      const client = protect(input);
      const temporaryPassword = generateTemporaryPassword();
      const passwordHash = await hashPassword(temporaryPassword);
      try {
        const { clientId, expiresAt } = await withTransaction(async (db) => {
          await rejectDuplicates(db, client, null);
          const id = await insertClient(db, client);
          const expires = await insertClientAccount(db, {
            clientId: id, email: client.email, passwordHash, validDays: TEMPORARY_PASSWORD_VALID_DAYS,
          });
          return { clientId: id, expiresAt: expires };
        });
        return {
          client: toDetail(await findClientById(clientId)),
          temporaryPassword,
          temporaryPasswordExpiresAt: expiresAt.toISOString(),
        };
      } catch (error) {
        return translateUnique(error);
      }
    },

    // Réinitialisation au guichet (décision du 2026-12-21) : le client a
    // oublié son mot de passe ; le bibliothécaire, qui l'a devant lui, lui en
    // remet un nouveau, provisoire. Effets, en une seule requête :
    // ancien mot de passe inutilisable, sessions ouvertes du client fermées
    // (version incrémentée), verrouillage levé (identité vérifiée au guichet).
    async resetPassword(clientId) {
      if (!clientId) throw clientNotFound();
      const temporaryPassword = generateTemporaryPassword();
      const passwordHash = await hashPassword(temporaryPassword);
      const expiresAt = await resetClientPassword({ clientId, passwordHash, validDays: TEMPORARY_PASSWORD_VALID_DAYS });
      if (!expiresAt) throw clientNotFound();
      return { temporaryPassword, temporaryPasswordExpiresAt: expiresAt.toISOString() };
    },

    async update(clientId, input) {
      const client = protect(input);
      try {
        await withTransaction(async (db) => {
          if (!clientId || !(await lockClient(db, clientId))) throw clientNotFound();
          await rejectDuplicates(db, client, clientId);
          await updateClient(db, clientId, client);
        });
      } catch (error) {
        translateUnique(error);
      }
      return toDetail(await findClientById(clientId));
    },
  };
}
