// Validation et normalisation des ISBN (F3).
//
// Comment : on retire tirets et espaces, puis on vérifie la forme et la clé de
// contrôle (ISBN-10 : modulo 11, « X » = 10 en dernière position ; ISBN-13 :
// pondération 1/3 modulo 10, préfixe 978 ou 979).
// Pourquoi la clé de contrôle : une faute de frappe sur un seul chiffre (ou
// l'inversion de deux chiffres voisins) est détectée avant d'enregistrer un
// livre introuvable par la suite.
// Pourquoi un module sans dépendance : les schémas zod, les services et les
// tests l'utilisent tel quel.

// Forme stockée en base : sans séparateur, « X » majuscule (livre_isbn_format).
export function normalizeIsbn(raw) {
  return String(raw).replace(/[\s-]/g, '').toUpperCase();
}

function isValidIsbn10(isbn) {
  if (!/^[0-9]{9}[0-9X]$/.test(isbn)) return false;
  const sum = [...isbn].reduce((total, char, index) => total + (char === 'X' ? 10 : Number(char)) * (10 - index), 0);
  return sum % 11 === 0;
}

function ean13CheckDigit(first12) {
  const sum = [...first12].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return String((10 - (sum % 10)) % 10);
}

function isValidIsbn13(isbn) {
  return /^97[89][0-9]{10}$/.test(isbn) && ean13CheckDigit(isbn.slice(0, 12)) === isbn[12];
}

// `isbn` doit déjà être normalisé.
export function isValidIsbn(isbn) {
  return isbn.length === 10 ? isValidIsbn10(isbn) : isValidIsbn13(isbn);
}

// Les deux écritures d'un même livre : un ISBN-10 et son ISBN-13 en « 978 ».
// Pourquoi : le schéma accepte les deux formes ; sans ce contrôle, le même
// livre pourrait être créé deux fois sous deux ISBN différents.
// Un ISBN-13 en « 979 » n'a pas d'équivalent ISBN-10.
export function isbnEquivalents(isbn) {
  if (isbn.length === 10) {
    const first12 = `978${isbn.slice(0, 9)}`;
    return [isbn, first12 + ean13CheckDigit(first12)];
  }
  if (isbn.startsWith('978')) {
    const body = isbn.slice(3, 12);
    const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (10 - index), 0);
    const check = (11 - (sum % 11)) % 11;
    return [isbn, body + (check === 10 ? 'X' : String(check))];
  }
  return [isbn];
}
