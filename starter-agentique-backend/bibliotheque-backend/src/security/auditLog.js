// Journal des actions (audit OWASP du 2026-12-21, contrôle 9.1).
//
// Comment : une ligne par action réussie qui modifie des données (prêt,
// retour, fiche client, catalogue…), avec QUI (identifiant opaque du compte
// connecté), QUOI (nom d'événement fixe) et SUR QUOI (identifiants techniques).
// L'heure et l'identifiant de requête sont ajoutés par le journal lui-même.
// Pourquoi : en cas d'erreur ou d'abus (un prêt contesté, une fiche modifiée),
// on doit pouvoir retrouver qui a fait quoi et quand.
// Pourquoi uniquement des identifiants techniques : le journal ne doit contenir
// ni nom, ni e-mail, ni numéro national, ni titre saisi (RGPD, contrôle 9.3) ;
// les identifiants permettent de retrouver le détail dans la base si besoin.
// Pourquoi APRÈS l'action : une tentative refusée (400, 403, 409) n'a rien
// modifié ; elle apparaît déjà dans la ligne d'accès http_request (ou forbidden).

// `target` : objet d'identifiants techniques, ex. { loanId, clientId }.
export function logAction(req, event, target = {}) {
  req.log?.info({ event, accountId: req.account?.id_compte, ...target });
}
