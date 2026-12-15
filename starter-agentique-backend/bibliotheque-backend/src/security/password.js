// Hachage et vérification des mots de passe (ADR-004).
//
// Pourquoi Argon2id : algorithme recommandé par l'OWASP ; il est volontairement
// coûteux en mémoire, ce qui rend très lente une attaque par force brute sur
// une base volée, même avec des cartes graphiques (A04/A07).
// Paramètres : profil minimal OWASP (19 Mio de mémoire, 2 passes, 1 fil), un
// compromis entre sécurité et temps de réponse de la connexion.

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
