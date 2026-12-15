// Numéro national belge : contrôle de format et masquage (F4, ADR-006).
//
// Comment : 11 chiffres ; les deux derniers sont une clé = 97 − (9 premiers
// chiffres mod 97). Pour les personnes nées à partir de 2000, le calcul se fait
// sur « 2 » suivi des 9 chiffres : les deux variantes sont donc acceptées.
// Pourquoi vérifier la clé : une faute de frappe enregistrerait un client sous
// un numéro faux, que la recherche exacte (par empreinte) ne retrouverait plus.
// Pourquoi ne pas vérifier la date de naissance : les numéros fictifs du jeu de
// données utilisent volontairement un mois impossible (13).

import { normalizeNationalNumber } from '../security/fieldCrypto.js';

function checkDigits(nineDigits) {
  return 97 - Number(BigInt(nineDigits) % 97n);
}

export function isValidNationalNumber(value) {
  const digits = normalizeNationalNumber(value);
  if (!/^\d{11}$/.test(digits)) return false;
  const body = digits.slice(0, 9);
  const check = Number(digits.slice(9));
  return check === checkDigits(body) || check === checkDigits(`2${body}`);
}

// Seuls les 3 derniers chiffres restent visibles (format du contrat d'API).
// Pourquoi 3 : assez pour que le bibliothécaire confirme l'identité d'une
// personne qui présente sa carte, trop peu pour reconstituer le numéro.
export function maskNationalNumber(plainText) {
  return `••••••••-${normalizeNationalNumber(plainText).slice(-3)}`;
}
