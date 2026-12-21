// Calcul TOTP maison (sans dépendance) comparé aux valeurs de test OFFICIELLES
// des normes : RFC 4226 (annexe D) et RFC 6238 (annexe B, SHA-1).
// Pourquoi : si le calcul différait d'un octet de la norme, les codes affichés
// par le téléphone ne seraient jamais acceptés.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { base32Encode, otpauthUri, stepAt, totpForStep, verifyTotp } from '../src/security/totp.js';

// Clé de test des RFC : la chaîne ASCII « 12345678901234567890 ».
const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii');

describe('TOTP (RFC 4226 / RFC 6238)', () => {
  it('reproduit les 10 codes HOTP de la RFC 4226', () => {
    const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
    assert.deepEqual(expected.map((_, counter) => totpForStep(RFC_SECRET, counter)), expected);
  });

  it('reproduit les codes TOTP SHA-1 de la RFC 6238 (6 derniers chiffres)', () => {
    const vectors = [[59, '287082'], [1_111_111_109, '081804'], [1_111_111_111, '050471'], [1_234_567_890, '005924'], [2_000_000_000, '279037']];
    for (const [seconds, code] of vectors) assert.equal(totpForStep(RFC_SECRET, stepAt(seconds * 1000)), code, String(seconds));
  });

  it('encode la clé en base32 comme les applications l\'attendent', () => {
    assert.equal(base32Encode(RFC_SECRET), 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  });

  it('accepte la période courante et ses voisines, refuse au-delà, et refuse une période déjà utilisée', () => {
    const now = 1_700_000_000_000;
    const current = stepAt(now);
    assert.equal(verifyTotp(RFC_SECRET, totpForStep(RFC_SECRET, current), { nowMs: now }), current);
    assert.equal(verifyTotp(RFC_SECRET, totpForStep(RFC_SECRET, current - 1), { nowMs: now }), current - 1);
    assert.equal(verifyTotp(RFC_SECRET, totpForStep(RFC_SECRET, current + 1), { nowMs: now }), current + 1);
    assert.equal(verifyTotp(RFC_SECRET, totpForStep(RFC_SECRET, current - 3), { nowMs: now }), null);
    assert.equal(verifyTotp(RFC_SECRET, totpForStep(RFC_SECRET, current), { nowMs: now, lastStep: current }), null);
  });

  it('refuse toute saisie qui n\'est pas exactement 6 chiffres', () => {
    for (const input of ['', '12345', '1234567', 'abcdef', ' 123456', null, 123456]) {
      assert.equal(verifyTotp(RFC_SECRET, input), null, String(input));
    }
  });

  it("construit l'adresse otpauth:// avec l'émetteur et les réglages standard", () => {
    const uri = otpauthUri('ABC', { issuer: 'Bibliothèque', accountName: 'biblio@example.test' });
    assert.match(uri, /^otpauth:\/\/totp\/Biblioth%C3%A8que%3Abiblio%40example\.test\?/);
    const params = new URL(uri.replace('otpauth://totp/', 'https://x/')).searchParams;
    assert.deepEqual([params.get('secret'), params.get('digits'), params.get('period'), params.get('algorithm')], ['ABC', '6', '30', 'SHA1']);
  });
});
