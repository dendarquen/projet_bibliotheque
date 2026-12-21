// Redirection HTTP → HTTPS par l'API elle-même (audit OWASP du 2026-12-21, 4.1).
//
// Comment : en production derrière un proxy de confiance (TRUST_PROXY ≥ 1),
// une requête arrivée en HTTP (X-Forwarded-Proto: http, ou sans proxy du
// tout) reçoit une redirection 308 vers la même adresse en HTTPS.
// Pourquoi, alors que le proxy doit déjà le faire : défense en profondeur. Si
// le proxy est mal réglé, aucune page ni réponse de l'API n'est servie en
// clair. 308 (et non 301) : la méthode et le corps sont conservés.
// Pourquoi la destination est construite depuis FRONTEND_ORIGIN, et jamais
// depuis l'en-tête Host : un Host falsifié ferait de l'API un tremplin vers
// un autre site (redirection ouverte). FRONTEND_ORIGIN est vérifiée HTTPS au
// démarrage en production (src/config.js).
// Pourquoi rien avec TRUST_PROXY = 0 : Node ne termine pas TLS lui-même ; sans
// proxy déclaré, toute requête paraîtrait HTTP et la redirection bouclerait.
// Pourquoi /api/health est épargnée : le superviseur du serveur la sonde en
// local, sans proxy ni HTTPS.

export function requireHttps({ nodeEnv, trustProxy, frontendOrigin }) {
  const active = nodeEnv === 'production' && trustProxy > 0;
  return (req, res, next) => {
    if (!active || req.secure || req.path === '/api/health') return next();
    req.log?.warn({ event: 'http_redirected', path: req.path });
    // originalUrl commence toujours par « / » : concaténé à l'origine, il ne
    // peut pas changer d'hôte (même « //autre-site » reste un chemin).
    return res.redirect(308, `${frontendOrigin}${req.originalUrl}`);
  };
}
