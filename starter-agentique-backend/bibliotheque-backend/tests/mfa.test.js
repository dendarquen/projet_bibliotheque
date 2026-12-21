// Double authentification du bibliothécaire (audit OWASP du 2026-12-21, 7.2).
//
// Cas d'abus couverts : utiliser la gestion sans activer la MFA ; activer ou
// remplacer la MFA d'un autre ou sans session ; utiliser la session « en
// attente » (mot de passe seul) ; deviner le code (verrouillage), y compris en
// se reconnectant avec le mot de passe entre deux essais ; rejouer un code ou
// un code de secours ; saisir le code trop tard ; clé ou codes dans le journal
// ou en clair dans la base.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import session from 'express-session';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { resetLibrarianMfa } from '../src/db/mfaReset.js';
import { closePool, createPool, getPool } from '../src/db/pool.js';
import { CLIENTS, LIBRARIAN_EMAIL } from '../src/db/seed/dataset.js';
import { seedDatabase } from '../src/db/seed/seedDatabase.js';
import { createLogger } from '../src/security/logger.js';
import { stepAt, totpForStep } from '../src/security/totp.js';
import { createTempDatabase, createTestSeedSecrets, skipWithoutDatabase as skip } from './helpers/tempDatabase.js';
import { buildTestConfig, createTestApp, TEST_ORIGIN } from './helpers/testApp.js';

const secrets = createTestSeedSecrets();

// Décodage base32 (pour jouer le rôle du téléphone dans le test).
function base32Decode(text) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of text) {
    value = (value << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

describe('Double authentification du bibliothécaire', { skip }, () => {
  const options = { librarianMfa: true, loginRateLimit: { limit: 1000 } };
  const { app, logLines } = createTestApp({ encryptionKey: secrets.encryptionKey, options });
  let tempDatabase;
  let secret; // clé (octets) telle que le « téléphone » l'a enregistrée
  let secretText;
  let recoveryCodes;

  const cookieOf = (response) => (response.headers['set-cookie'] ?? [''])[0].split(';')[0];
  const post = (url, cookie, body, target = app) => request(target).post(url).set('Origin', TEST_ORIGIN).set('Cookie', cookie ?? '').send(body);
  const get = (url, cookie) => request(app).get(url).set('Cookie', cookie ?? '');
  const login = (email = LIBRARIAN_EMAIL, password = secrets.accountPassword, target = app) =>
    post('/api/auth/login', '', { email, password }, target);
  // Code du « téléphone » pour la période courante.
  const phoneCode = (offset = 0) => totpForStep(secret, stepAt(Date.now()) + offset);
  // Pourquoi : un code ne sert qu'une fois par période de 30 s ; pour enchaîner
  // plusieurs connexions dans le même test, on efface la période consommée.
  const forgetLastStep = () => getPool().query("UPDATE compte SET totp_dernier_pas = NULL WHERE role = 'bibliothecaire'");
  const unlock = () => getPool().query("UPDATE compte SET echecs_connexion = 0, verrouille_jusqu_a = NULL WHERE role = 'bibliothecaire'");
  // Un code à 6 chiffres sûrement faux (différent des 3 périodes acceptées).
  function wrongCode() {
    const valid = new Set([-1, 0, 1].map(phoneCode));
    for (let n = 0; ; n += 1) {
      const candidate = String(n).padStart(6, '0');
      if (!valid.has(candidate)) return candidate;
    }
  }
  async function fullLogin() {
    await forgetLastStep();
    const pending = cookieOf(await login());
    const done = await post('/api/auth/login/mfa', pending, { code: phoneCode() });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    return cookieOf(done);
  }

  before(async () => {
    tempDatabase = await createTempDatabase();
    await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets });
    createPool(tempDatabase.appUrl);
  });

  after(async () => {
    await closePool();
    await tempDatabase?.drop();
  });

  it("exige l'activation avant toute action de gestion", async () => {
    const response = await login();
    assert.equal(response.status, 200);
    assert.equal(response.body.user.mfaSetupRequired, true);
    const cookie = cookieOf(response);
    const refused = await get('/api/clients', cookie);
    assert.equal(refused.status, 403);
    assert.equal(refused.body.error.code, 'MFA_SETUP_REQUIRED');
    assert.equal((await post('/api/loans', cookie, {})).status, 403);
    assert.equal((await get('/api/auth/me', cookie)).body.user.mfaSetupRequired, true);
  });

  it("refuse l'activation sans session, à un client, avec des paramètres, ou un code faux", async () => {
    assert.equal((await post('/api/auth/mfa/setup', '')).status, 401);
    const client = cookieOf(await login(CLIENTS.alice.email));
    assert.equal((await post('/api/auth/mfa/setup', client)).status, 403);
    const librarian = cookieOf(await login());
    assert.equal((await post('/api/auth/mfa/setup', librarian, { secret: 'IMPOSE' })).status, 400);
    assert.equal((await post('/api/auth/mfa/confirm', librarian, { code: '123456' })).status, 409, 'aucune activation en cours');
    assert.equal((await request(app).post('/api/auth/mfa/setup').set('Cookie', librarian)).status, 403, 'sans Origin');
  });

  it('active la MFA : clé remise, confirmée par un premier code, codes de secours montrés une fois', async () => {
    const cookie = cookieOf(await login());
    const setup = await post('/api/auth/mfa/setup', cookie);
    assert.equal(setup.status, 200);
    assert.equal(setup.headers['cache-control'], 'no-store');
    assert.match(setup.body.secret, /^[A-Z2-7]{32}$/);
    assert.match(setup.body.otpauthUri, /^otpauth:\/\/totp\/.*secret=[A-Z2-7]{32}/);
    secretText = setup.body.secret;
    secret = base32Decode(secretText);

    // En base : chiffrée, jamais en clair.
    const { rows: [row] } = await getPool().query("SELECT totp_secret_chiffre, totp_actif FROM compte WHERE role = 'bibliothecaire'");
    assert.equal(row.totp_actif, false);
    assert.ok(!row.totp_secret_chiffre.includes(secret), 'clé en clair en base');
    assert.equal(row.totp_secret_chiffre.length, 12 + 16 + 20);

    assert.equal((await post('/api/auth/mfa/confirm', cookie, { code: wrongCode() })).status, 400);
    assert.equal((await post('/api/auth/mfa/confirm', cookie, { code: 'abcdef' })).status, 400);
    const confirmed = await post('/api/auth/mfa/confirm', cookie, { code: phoneCode() });
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
    assert.equal(confirmed.headers['cache-control'], 'no-store');
    recoveryCodes = confirmed.body.recoveryCodes;
    assert.equal(recoveryCodes.length, 10);
    assert.equal(new Set(recoveryCodes).size, 10);
    for (const code of recoveryCodes) assert.match(code, /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
    assert.equal(confirmed.body.user.mfaSetupRequired, false);
    assert.equal((await get('/api/clients', cookie)).status, 200);
    // Déjà active : ne peut pas être remplacée avec une simple session.
    assert.equal((await post('/api/auth/mfa/setup', cookie)).status, 409);
    const stored = await getPool().query("SELECT count(*)::int AS n FROM code_secours c JOIN compte a USING (id_compte) WHERE a.role = 'bibliothecaire'");
    assert.equal(stored.rows[0].n, 10);
    const hashes = (await getPool().query('SELECT code_empreinte FROM code_secours')).rows.map((r) => r.code_empreinte);
    assert.ok(hashes.every((hash) => /^[0-9a-f]{64}$/.test(hash) && !recoveryCodes.some((code) => hash.includes(code))));
  });

  it("connexion en deux temps : le mot de passe seul n'ouvre aucun droit", async () => {
    await forgetLastStep();
    const first = await login();
    assert.equal(first.status, 200);
    assert.deepEqual(first.body, { mfaRequired: true });
    const pending = cookieOf(first);
    assert.equal((await get('/api/clients', pending)).status, 401);
    assert.equal((await get('/api/auth/me', pending)).status, 401);
    assert.equal((await post('/api/auth/password', pending, { currentPassword: secrets.accountPassword, newPassword: 'x'.repeat(20) })).status, 401);

    const wrong = await post('/api/auth/login/mfa', pending, { code: wrongCode() });
    assert.equal(wrong.status, 400);
    assert.ok(wrong.body.error.fields.code);
    const done = await post('/api/auth/login/mfa', pending, { code: phoneCode() });
    assert.equal(done.status, 200);
    assert.equal(done.body.user.role, 'bibliothecaire');
    assert.equal(done.body.user.mfaSetupRequired, false);
    const full = cookieOf(done);
    assert.notEqual(full, pending, 'identifiant de session renouvelé');
    assert.equal((await get('/api/clients', full)).status, 200);
    assert.equal((await post('/api/auth/login/mfa', full, { code: phoneCode() })).status, 401, 'plus de connexion en attente');
  });

  it("refuse de rejouer un code déjà utilisé, même immédiatement", async () => {
    await forgetLastStep();
    const code = phoneCode(1);
    assert.equal((await post('/api/auth/login/mfa', cookieOf(await login()), { code })).status, 200);
    assert.equal((await post('/api/auth/login/mfa', cookieOf(await login()), { code })).status, 400);
    await unlock();
  });

  it("accepte un code de secours une seule fois (saisie tolérante) et dit combien il en reste", async () => {
    const lower = recoveryCodes[0].toLowerCase().replace('-', ' ');
    const used = await post('/api/auth/login/mfa', cookieOf(await login()), { code: lower });
    assert.equal(used.status, 200, JSON.stringify(used.body));
    assert.equal(used.body.recoveryCodesLeft, 9);
    assert.equal((await post('/api/auth/login/mfa', cookieOf(await login()), { code: recoveryCodes[0] })).status, 400);
    await unlock();
  });

  it('refuse le second facteur sans connexion en attente, ou trop tard', async () => {
    assert.equal((await post('/api/auth/login/mfa', '', { code: '123456' })).status, 401);
    const { app: hurried } = createTestApp({ encryptionKey: secrets.encryptionKey, options: { ...options, mfaPendingTimeoutMs: 1 } });
    await forgetLastStep();
    const pending = cookieOf(await login(LIBRARIAN_EMAIL, secrets.accountPassword, hurried));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const late = await post('/api/auth/login/mfa', pending, { code: phoneCode() }, hurried);
    assert.equal(late.status, 401);
    assert.match(late.body.error.message, /Délai/);
  });

  it('verrouille après 5 mauvais codes, même en se reconnectant avec le mot de passe entre deux essais', async () => {
    await unlock();
    let pending = cookieOf(await login());
    for (let i = 0; i < 3; i += 1) assert.equal((await post('/api/auth/login/mfa', pending, { code: wrongCode() })).status, 400);
    // Le mot de passe juste ne remet PAS le compteur à zéro.
    pending = cookieOf(await login());
    assert.equal((await post('/api/auth/login/mfa', pending, { code: wrongCode() })).status, 400);
    const fifth = await post('/api/auth/login/mfa', pending, { code: wrongCode() });
    assert.equal(fifth.status, 401);
    assert.match(fifth.body.error.message, /verrouillé/);
    // Verrouillé : même le bon mot de passe puis le bon code sont refusés.
    assert.equal((await login()).status, 401);
    await unlock();
    assert.ok(await fullLogin());
  });

  it("ne concerne pas les clients", async () => {
    const response = await login(CLIENTS.alice.email);
    assert.equal(response.body.user.role, 'client');
    assert.equal(response.body.user.mfaSetupRequired, false);
    assert.equal((await get('/api/me', cookieOf(response))).status, 200);
  });

  it("est exigée par défaut par l'application (aucune option)", async () => {
    const defaultApp = createApp({
      config: buildTestConfig(undefined, secrets.encryptionKey),
      logger: createLogger({ level: 'silent' }),
      sessionStore: new session.MemoryStore(),
    });
    const response = await request(defaultApp).post('/api/auth/login').set('Origin', TEST_ORIGIN)
      .send({ email: LIBRARIAN_EMAIL, password: secrets.accountPassword });
    assert.deepEqual(response.body, { mfaRequired: true });
  });

  it('téléphone perdu : `npm run mfa:reset` désactive la MFA, ferme les sessions, impose une réactivation', async () => {
    const opened = await fullLogin();
    assert.equal(await resetLibrarianMfa({ connectionString: tempDatabase.ownerUrl, email: 'inconnu@example.test' }), false);
    assert.equal(await resetLibrarianMfa({ connectionString: tempDatabase.ownerUrl, email: CLIENTS.alice.email }), false, 'jamais un client');
    assert.equal(await resetLibrarianMfa({ connectionString: tempDatabase.ownerUrl, email: LIBRARIAN_EMAIL.toUpperCase() }), true);
    assert.equal((await get('/api/clients', opened)).status, 401, 'session fermée');
    const again = await login();
    assert.equal(again.body.user.mfaSetupRequired, true, 'réactivation exigée');
    assert.equal((await get('/api/clients', cookieOf(again))).status, 403);
    const codes = await getPool().query('SELECT count(*)::int AS n FROM code_secours');
    assert.equal(codes.rows[0].n, 0);
  });

  it('journalise les étapes sans jamais la clé, les codes ni les codes de secours', () => {
    const journal = logLines.join('\n');
    for (const event of ['mfa_setup_started', 'mfa_enabled', 'login_mfa_pending', 'recovery_code_used']) {
      assert.ok(journal.includes(`"${event}"`), event);
    }
    assert.ok(journal.includes('"bad_second_factor"'));
    assert.ok(!journal.includes(secretText), 'clé TOTP dans le journal');
    for (const code of recoveryCodes) assert.ok(!journal.includes(code) && !journal.includes(code.replace('-', '')), 'code de secours dans le journal');
  });
});
