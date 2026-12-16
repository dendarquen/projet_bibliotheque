// Tests de la validation de configuration.
// Pourquoi : une configuration fautive doit bloquer le démarrage avec un message
// utile, sans jamais recopier une valeur qui pourrait être un secret.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ConfigError, loadAppConfig, loadBackupConfig } from '../src/config.js';

const validEnv = {
  NODE_ENV: 'test',
  PORT: '3000',
  FRONTEND_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgres://app:motdepassefictif@localhost:5432/bibliotheque',
  SESSION_SECRET: 'secret-de-test-fictif-de-plus-de-32-caracteres',
  // 32 octets nuls en base64 : valeur de test, ne chiffre rien de réel.
  DATA_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64'),
};

describe('loadAppConfig', () => {
  it('accepte une configuration complète', () => {
    const config = loadAppConfig(validEnv);
    assert.equal(config.port, 3000);
    assert.equal(config.frontendOrigin, 'http://localhost:5173');
    assert.ok(Object.isFrozen(config));
  });

  it('liste toutes les variables manquantes en une fois', () => {
    assert.throws(
      () => loadAppConfig({}),
      (error) =>
        error instanceof ConfigError &&
        error.message.includes('FRONTEND_ORIGIN') &&
        error.message.includes('DATABASE_URL'),
    );
  });

  it("refuse une origine frontend avec chemin (elle servira à CORS et au contrôle d'Origin)", () => {
    assert.throws(() => loadAppConfig({ ...validEnv, FRONTEND_ORIGIN: 'http://localhost:5173/app' }), ConfigError);
  });

  // Jalon 6 : OpenAI facultatif. Pourquoi : aucun appel réel avant la
  // validation RGPD ; sans clé, l'API démarre et les recommandations répondent 503.
  it('démarre sans configuration OpenAI (service de recommandation désactivé)', () => {
    const { openai } = loadAppConfig(validEnv);
    assert.equal(openai.apiKey, null);
    assert.equal(openai.timeoutMs, 20_000);
  });

  it('exige un modèle dès qu\'une clé OpenAI est fournie, sans recopier la clé', () => {
    const key = 'sk-cle-fictive-a-ne-pas-afficher';
    assert.throws(
      () => loadAppConfig({ ...validEnv, OPENAI_API_KEY: key }),
      (error) => error instanceof ConfigError && error.message.includes('OPENAI_MODEL') && !error.message.includes(key),
    );
    assert.equal(loadAppConfig({ ...validEnv, OPENAI_API_KEY: key, OPENAI_MODEL: 'modele-fictif' }).openai.model, 'modele-fictif');
  });

  it('refuse un délai OpenAI hors bornes ou non entier', () => {
    for (const value of ['0', '999', '60001', 'abc', '1500.5']) {
      assert.throws(() => loadAppConfig({ ...validEnv, OPENAI_TIMEOUT_MS: value }), ConfigError, value);
    }
  });

  // Jalon 7 (décision du 2026-12-16) : échec sûr en production.
  it('refuse de démarrer en production sans HTTPS ou avec le journal coupé', () => {
    const production = { ...validEnv, NODE_ENV: 'production', FRONTEND_ORIGIN: 'https://bibliotheque.example.test' };
    assert.equal(loadAppConfig(production).nodeEnv, 'production');
    assert.throws(
      () => loadAppConfig({ ...production, FRONTEND_ORIGIN: 'http://bibliotheque.example.test' }),
      (error) => error instanceof ConfigError && error.message.includes('HTTPS'),
    );
    assert.throws(() => loadAppConfig({ ...production, LOG_LEVEL: 'silent' }), (error) => error.message.includes('LOG_LEVEL'));
    // En développement, HTTP et silent restent permis (localhost, tests).
    assert.equal(loadAppConfig({ ...validEnv, LOG_LEVEL: 'silent' }).logLevel, 'silent');
  });

  it('refuse un secret de session trop court', () => {
    assert.throws(
      () => loadAppConfig({ ...validEnv, SESSION_SECRET: 'court' }),
      (error) => error instanceof ConfigError && error.message.includes('SESSION_SECRET') && !error.message.includes('court'),
    );
  });

  it("n'affiche jamais la valeur d'une URL invalide", () => {
    const secretLike = 'mysql://root:SuperSecret@host/db';
    assert.throws(
      () => loadAppConfig({ ...validEnv, DATABASE_URL: secretLike }),
      (error) => error instanceof ConfigError && !error.message.includes('SuperSecret'),
    );
  });
});

// Jalon 8 : clé de sauvegarde. Pourquoi exiger une clé DISTINCTE de
// DATA_ENCRYPTION_KEY : une fuite de l'une ne doit pas ouvrir l'autre.
describe('loadBackupConfig', () => {
  const backupEnv = {
    DATABASE_MIGRATION_URL: 'postgres://owner:motdepassefictif@localhost:5432/bibliotheque',
    DATA_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64'),
    BACKUP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  };

  it('accepte une configuration complète', () => {
    const config = loadBackupConfig(backupEnv);
    assert.equal(config.backupKey.length, 32);
    assert.equal(config.pgBinDir, null);
  });

  it('refuse une clé absente, mal formée ou identique à DATA_ENCRYPTION_KEY, sans la recopier', () => {
    for (const BACKUP_ENCRYPTION_KEY of [undefined, 'trop-courte', backupEnv.DATA_ENCRYPTION_KEY]) {
      assert.throws(
        () => loadBackupConfig({ ...backupEnv, BACKUP_ENCRYPTION_KEY }),
        (error) => error instanceof ConfigError && error.message.includes('BACKUP_ENCRYPTION_KEY')
          && !error.message.includes('trop-courte'),
      );
    }
  });
});
