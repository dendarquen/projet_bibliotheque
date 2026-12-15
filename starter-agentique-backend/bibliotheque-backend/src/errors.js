// Erreur métier prévue, traduite en réponse HTTP par le gestionnaire central.
//
// Pourquoi une classe dédiée : les services signalent un refus attendu (404,
// 409…) avec un code du contrat d'API, sans connaître Express. Toute autre
// exception est considérée comme inattendue et reçoit un message générique,
// pour ne jamais exposer de détail technique (A02/A10).
export class AppError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}
