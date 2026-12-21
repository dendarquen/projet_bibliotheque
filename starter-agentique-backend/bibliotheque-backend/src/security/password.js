// Hachage et vérification des mots de passe (ADR-004).
//
// Pourquoi Argon2id : algorithme recommandé par l'OWASP ; il est volontairement
// coûteux en mémoire, ce qui rend très lente une attaque par force brute sur
// une base volée, même avec des cartes graphiques (A04/A07).
// Paramètres : profil minimal OWASP (19 Mio de mémoire, 2 passes, 1 fil), un
// compromis entre sécurité et temps de réponse de la connexion.

import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';

const HASH_OPTIONS = Object.freeze({
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
});

// Le résultat (format PHC « $argon2id$v=19$m=…$sel$hash ») contient le sel
// aléatoire et les paramètres : on ne stocke rien d'autre, et deux comptes au
// même mot de passe ont des hachés différents.
export function hashPassword(plainPassword) {
  return argon2.hash(plainPassword, HASH_OPTIONS);
}

// Pourquoi argon2.verify et pas une comparaison de chaînes : la vérification
// relit les paramètres du haché et compare en temps constant.
export function verifyPassword(passwordHash, plainPassword) {
  return argon2.verify(passwordHash, plainPassword);
}

// Mot de passe provisoire remis au guichet (création du compte ou
// réinitialisation) : 18 octets aléatoires → 24 caractères base64url
// (≈ 144 bits). Pourquoi aussi long : il ne doit pas pouvoir être deviné ;
// il n'est jamais stocké en clair (seul son haché l'est) ni journalisé.
export function generateTemporaryPassword() {
  return randomBytes(18).toString('base64url');
}

// Durée de validité d'un mot de passe provisoire (décision du 2026-12-21).
// Pourquoi une limite : un mot de passe remis sur papier et jamais utilisé ne
// doit pas rester une porte d'entrée indéfiniment (audit OWASP, 7.4).
export const TEMPORARY_PASSWORD_VALID_DAYS = 7;

// Longueur minimale d'un mot de passe choisi par l'utilisateur (règle A07 :
// la longueur protège mieux que des règles de complexité). Plafond : évite de
// faire hacher un texte énorme (coût CPU, A06).
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 1024;
