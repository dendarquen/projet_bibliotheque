// Tests unitaires de requireRole (AB2).
// Pourquoi isolés : aucune route métier réservée à un rôle n'existe encore
// (elles arrivent aux jalons 4 et 5) ; la garde doit être prouvée dès maintenant.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AppError } from '../src/errors.js';
import { requireRole } from '../src/middlewares/requireAuth.js';

function run(middleware, account) {
  let received = 'non appelé';
  middleware({ account, path: '/api/test' }, {}, (error) => {
    received = error;
  });
  return received;
}

describe('requireRole', () => {
  it('laisse passer le rôle autorisé', () => {
    assert.equal(run(requireRole('bibliothecaire'), { role: 'bibliothecaire' }), undefined);
  });

  it('refuse un client sur une route de bibliothécaire avec 403 FORBIDDEN', () => {
    const error = run(requireRole('bibliothecaire'), { role: 'client' });
    assert.ok(error instanceof AppError);
    assert.equal(error.status, 403);
    assert.equal(error.code, 'FORBIDDEN');
  });

  it('refuse par défaut si aucun compte n\'est chargé', () => {
    assert.equal(run(requireRole('client'), undefined).status, 403);
  });
});
