// Erreur métier prévue, traduite en réponse HTTP par le gestionnaire central.
//
// Pourquoi une classe dédiée : les services signalent un refus attendu (404,
// 409…) avec un code du contrat d'API, sans connaître Express. Toute autre
// exception est considérée comme inattendue et reçoit un message générique,
// pour ne jamais exposer de détail technique (A02/A10).
// `extra` : champs supplémentaires prévus par le contrat pour un code précis
// (ex. nextAvailableAt pour QUOTA_EXCEEDED), ajoutés tels quels à l'erreur.
export class AppError extends Error {
  constructor(status, code, message, fields, extra) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.extra = extra;
  }
}
