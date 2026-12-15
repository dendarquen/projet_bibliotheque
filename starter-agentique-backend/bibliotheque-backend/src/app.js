// Assemblage de l'application Express : middlewares, routes, gestion d'erreurs.
//
// Pourquoi séparer app.js de server.js : les tests importent l'application et
// l'interrogent en mémoire (supertest) sans ouvrir de port ni dépendre de
// l'ordre de démarrage.
//
// Socle du jalon 1 : les protections suivantes (Helmet, CORS, sessions,
// vérification d'Origin, limitation de débit) s'ajoutent ici aux jalons 3 et 7.

import express from 'express';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { catalogRouter } from './routes/catalog.js';
import { healthRouter } from './routes/health.js';

export function createApp() {
  const app = express();

  // Pourquoi : l'en-tête X-Powered-By annonce « Express » et facilite le choix
  // d'une attaque ciblée ; il n'apporte rien au client.
  app.disable('x-powered-by');

  // Pourquoi une limite de 10 ko : aucune requête du contrat n'en a besoin de
  // plus ; un corps énorme ne sert qu'à épuiser la mémoire (AB14, A06).
  app.use(express.json({ limit: '10kb' }));

  app.use('/api', healthRouter);
  app.use('/api', catalogRouter);

  // Toujours en dernier : ils reçoivent ce qu'aucune route n'a traité.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
