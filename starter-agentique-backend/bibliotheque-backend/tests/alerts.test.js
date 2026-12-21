// Alertes sur les comportements anormaux (audit OWASP du 2026-12-21, 9.2).
//
// 1. La sentinelle seule, avec une horloge simulée : seuils, fenêtre
//    glissante, silence de 15 min, compteurs par compte, mémoire bornée.
// 2. L'application réelle attaquée : force brute, compte verrouillé (mot de
//    passe et second facteur), rafale d'accès refusés, limite de débit ; on
//    lit les lignes d'alerte écrites et on vérifie qu'elles ne contiennent ni
//    e-mail, ni IP, ni mot de passe.
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { closePool, createPool, getPool } from '../src/db/pool.js';
import { CLIENTS, LIBRARIAN_EMAIL } from '../src/db/seed/dataset.js';
import { seedDatabase } from '../src/db/seed/seedDatabase.js';
import { ALERT_COOLDOWN_MS, createAlertMonitor } from '../src/security/alerts.js';
import { createLogger } from '../src/security/logger.js';
import { createTempDatabase, createTestSeedSecrets, skipWithoutDatabase as skip } from './helpers/tempDatabase.js';
import { createTestApp, TEST_ORIGIN } from './helpers/testApp.js';

const MINUTE = 60_000;

function monitorWithClock() {
  const clock = { time: 1_000_000 };
  const alerts = [];
  const monitor = createAlertMonitor({ emit: (alert, message) => alerts.push({ ...alert, message }), now: () => clock.time });
  return { monitor, alerts, clock };
}
const failure = (extra = {}) => ({ event: 'login_failure', reason: 'bad_password', accountId: 'a1', ...extra });

describe('Sentinelle d’alertes (horloge simulée)', () => {
  it('force brute : rien sous le seuil, une alerte au 20ᵉ échec en 5 min', () => {
    const { monitor, alerts } = monitorWithClock();
    for (let i = 0; i < 19; i += 1) monitor.observe(failure({ accountId: `a${i}` }));
    assert.equal(alerts.length, 0);
    monitor.observe(failure());
    assert.equal(alerts.length, 1);
    assert.deepEqual(
      { alert: alerts[0].alert, count: alerts[0].count, windowMinutes: alerts[0].windowMinutes },
      { alert: 'brute_force_suspected', count: 20, windowMinutes: 5 },
    );
    assert.match(alerts[0].message, /force brute/);
  });

  it('fenêtre glissante : 20 échecs étalés sur plus de 5 min ne déclenchent rien', () => {
    const { monitor, alerts, clock } = monitorWithClock();
    for (let i = 0; i < 40; i += 1) {
      monitor.observe(failure());
      clock.time += 20_000; // un échec toutes les 20 s → 15 par fenêtre de 5 min
    }
    assert.equal(alerts.length, 0);
  });

  it('silence de 15 min entre deux alertes identiques, puis rappel du nombre tu', () => {
    const { monitor, alerts, clock } = monitorWithClock();
    for (let i = 0; i < 25; i += 1) monitor.observe(failure());
    assert.equal(alerts.length, 1, '5 échecs de plus pendant le silence : pas de 2ᵉ alerte');
    clock.time += ALERT_COOLDOWN_MS - 1;
    for (let i = 0; i < 25; i += 1) monitor.observe(failure());
    assert.equal(alerts.length, 1);
    clock.time += 1;
    for (let i = 0; i < 20; i += 1) monitor.observe(failure());
    assert.equal(alerts.length, 2);
    assert.ok(alerts[1].suppressedSinceLastAlert > 0);
  });

  it('alertes par compte : verrouillage (mot de passe, changement de mot de passe, second facteur), code de secours, MFA activée', () => {
    const { monitor, alerts } = monitorWithClock();
    monitor.observe(failure({ reason: 'account_locked_now', accountId: 'a1' }));
    monitor.observe({ event: 'password_change_failure', reason: 'account_locked_now', accountId: 'a2' });
    monitor.observe(failure({ reason: 'bad_second_factor', locked: true, accountId: 'b1' }));
    monitor.observe(failure({ reason: 'bad_second_factor', locked: false, accountId: 'b1' }));
    monitor.observe({ event: 'recovery_code_used', accountId: 'b1', left: 9 });
    monitor.observe({ event: 'mfa_enabled', accountId: 'b1' });
    assert.deepEqual(alerts.map((alert) => `${alert.alert}:${alert.accountId}`), [
      'account_locked:a1', 'account_locked:a2', 'account_locked:b1', 'recovery_code_used:b1', 'mfa_enabled:b1',
    ]);
    // Même compte reverrouillé pendant le silence : pas de doublon ; autre compte : oui.
    monitor.observe(failure({ reason: 'account_locked_now', accountId: 'a1' }));
    monitor.observe(failure({ reason: 'account_locked_now', accountId: 'a3' }));
    assert.deepEqual(alerts.slice(5).map((alert) => alert.accountId), ['a3']);
  });

  it('rafales : accès refusés (≥ 10), limites de débit (≥ 5), erreurs serveur (≥ 5)', () => {
    const { monitor, alerts } = monitorWithClock();
    for (let i = 0; i < 5; i += 1) monitor.observe({ event: 'forbidden', accountId: 'c1', path: '/clients' });
    for (let i = 0; i < 5; i += 1) monitor.observe({ event: 'origin_rejected', method: 'POST', path: '/loans' });
    for (let i = 0; i < 3; i += 1) monitor.observe({ event: 'login_rate_limited' });
    for (let i = 0; i < 2; i += 1) monitor.observe({ event: 'api_rate_limited' });
    for (let i = 0; i < 4; i += 1) monitor.observe({ event: 'unexpected_error' });
    monitor.observe({ event: 'unhandled_rejection' });
    assert.deepEqual(alerts.map((alert) => alert.alert), ['access_denied_burst', 'rate_limit_burst', 'server_error_burst']);
  });

  it("ignore les événements ordinaires, les lignes sans objet et ses propres alertes", () => {
    const { monitor, alerts } = monitorWithClock();
    for (let i = 0; i < 100; i += 1) {
      monitor.observe({ event: 'http_request' });
      monitor.observe({ event: 'login_success', accountId: 'a1' });
      monitor.observe({ event: 'alert', alert: 'brute_force_suspected' });
      monitor.observe('texte libre');
      monitor.observe(null);
    }
    assert.equal(alerts.length, 0);
  });

  it('mémoire bornée : une attaque sur 50 000 comptes ne garde pas 50 000 compteurs', () => {
    const { monitor, alerts, clock } = monitorWithClock();
    for (let i = 0; i < 50_000; i += 1) {
      monitor.observe({ event: 'recovery_code_used', accountId: `x${i}` });
      clock.time += 20 * MINUTE; // chaque compteur devient inactif et purgeable
    }
    assert.equal(alerts.length, 50_000);
  });

  it("une panne de la sentinelle n'empêche ni de journaliser ni de répondre", () => {
    const lines = [];
    const destination = new Writable({ write(chunk, encoding, callback) { lines.push(chunk.toString()); callback(); } });
    const logger = createLogger({
      destination,
      alerts: { rules: [{ alert: 'x', match: () => { throw new Error('panne'); }, threshold: 1, windowMs: MINUTE }] },
    });
    assert.doesNotThrow(() => logger.warn({ event: 'login_failure' }));
    assert.equal(lines.length, 1);
  });

  it("écrit l'alerte au niveau error, avec un message en clair, dans le journal (y compris depuis un journal enfant)", () => {
    const lines = [];
    const destination = new Writable({ write(chunk, encoding, callback) { lines.push(JSON.parse(chunk.toString())); callback(); } });
    const logger = createLogger({ destination });
    logger.child({ reqId: 'r1' }).warn({ event: 'recovery_code_used', accountId: 'b1', left: 3 });
    const alert = lines.find((line) => line.event === 'alert');
    assert.equal(alert.level, 50);
    assert.equal(alert.alert, 'recovery_code_used');
    assert.match(alert.msg, /code de secours/);
    // La ligne d'origine est écrite AVANT l'alerte qu'elle déclenche.
    assert.equal(lines[0].event, 'recovery_code_used');
  });
});

describe("Alertes dans l'application attaquée", { skip }, () => {
  const secrets = createTestSeedSecrets();
  const { app, logLines } = createTestApp({ encryptionKey: secrets.encryptionKey, options: { loginRateLimit: { limit: 1000 } } });
  let tempDatabase;

  const login = (email, password) => request(app).post('/api/auth/login').set('Origin', TEST_ORIGIN).send({ email, password });
  const alertsWritten = () => logLines.map((line) => JSON.parse(line)).filter((line) => line.event === 'alert');

  before(async () => {
    tempDatabase = await createTempDatabase();
    await seedDatabase({ connectionString: tempDatabase.ownerUrl, ...secrets });
    createPool(tempDatabase.appUrl);
  });

  after(async () => {
    await closePool();
    await tempDatabase?.drop();
  });

  it('5 mauvais mots de passe sur un compte → alerte « compte verrouillé » pour CE compte', async () => {
    for (let i = 0; i < 5; i += 1) assert.equal((await login(CLIENTS.alice.email, `Faux-mot-de-passe-${i}`)).status, 401);
    const { rows: [account] } = await getPool().query('SELECT id_compte FROM compte WHERE email = $1', [CLIENTS.alice.email]);
    const locked = alertsWritten().filter((alert) => alert.alert === 'account_locked');
    assert.equal(locked.length, 1);
    assert.equal(locked[0].accountId, account.id_compte);
  });

  it('pulvérisation sur des e-mails inconnus → alerte « force brute » une seule fois', async () => {
    for (let i = 0; i < 30; i += 1) await login(`inconnu${i}@example.test`, 'Faux-mot-de-passe');
    assert.equal(alertsWritten().filter((alert) => alert.alert === 'brute_force_suspected').length, 1);
  });

  it('rafale de requêtes venant d’un autre site → alerte « accès refusés »', async () => {
    for (let i = 0; i < 10; i += 1) {
      assert.equal((await request(app).post('/api/auth/login').set('Origin', 'https://site-pirate.example').send({})).status, 403);
    }
    assert.equal(alertsWritten().filter((alert) => alert.alert === 'access_denied_burst').length, 1);
  });

  it('limite de connexion par IP atteinte en rafale → alerte « limites de débit »', async () => {
    const { app: strict, logLines: strictLines } = createTestApp({ encryptionKey: secrets.encryptionKey, options: { loginRateLimit: { limit: 1 } } });
    for (let i = 0; i < 7; i += 1) {
      await request(strict).post('/api/auth/login').set('Origin', TEST_ORIGIN).send({ email: LIBRARIAN_EMAIL, password: 'x' });
    }
    const alerts = strictLines.map((line) => JSON.parse(line)).filter((line) => line.event === 'alert');
    assert.deepEqual(alerts.map((alert) => alert.alert).filter((name) => name === 'rate_limit_burst'), ['rate_limit_burst']);
  });

  it("les alertes ne contiennent ni e-mail, ni adresse IP, ni mot de passe", () => {
    const text = JSON.stringify(alertsWritten());
    assert.ok(alertsWritten().length >= 3);
    assert.ok(!text.includes('@'), 'e-mail');
    assert.ok(!/\b\d{1,3}(\.\d{1,3}){3}\b|::/.test(text), 'adresse IP');
    assert.ok(!text.includes('Faux-mot-de-passe'), 'mot de passe');
    for (const alert of alertsWritten()) {
      assert.deepEqual(
        Object.keys(alert).filter((key) => !['level', 'time', 'msg', 'event', 'alert', 'count', 'windowMinutes', 'suppressedSinceLastAlert', 'accountId'].includes(key)),
        [],
      );
    }
  });
});
