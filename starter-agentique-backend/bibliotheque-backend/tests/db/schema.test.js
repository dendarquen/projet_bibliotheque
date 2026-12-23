// Tests d'intégration du schéma PostgreSQL (validation commune du jalon 1).
//
// Comment : chaque exécution crée une base VIDE et deux rôles au nom aléatoire,
// applique puis rejoue les migrations, vérifie contraintes, index et privilèges,
// puis supprime tout. Les données insérées sont fictives.
// Pourquoi une base jetable : les tests doivent partir d'un état connu et ne
// jamais toucher la base de développement (docs/rules/development.md).
// Nécessite TEST_DATABASE_ADMIN_URL (compte administrateur d'un serveur de
// test) ; sans elle, les tests sont ignorés et le signalent.

import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { runMigrations } from '../../src/db/migrator.js';
import { createTempDatabase, skipWithoutDatabase as skip } from '../helpers/tempDatabase.js';

// Codes SQLSTATE attendus. Pourquoi les vérifier : l'API s'appuiera sur eux
// pour répondre 409 (unicité) ou 400 (contrôle) ; un autre code serait un bug.
const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';
// ON DELETE RESTRICT : 23001 depuis PostgreSQL 18, 23503 avant (ADR-002 : ≥ 15).
const RESTRICT_VIOLATIONS = ['23001', '23503'];
const CHECK_VIOLATION = '23514';
const INSUFFICIENT_PRIVILEGE = '42501';

// `code` peut être une liste quand le code dépend de la version de PostgreSQL.
async function rejectsWithCode(promise, code) {
  await assert.rejects(promise, (error) => {
    const expected = Array.isArray(code) ? code : [code];
    assert.ok(expected.includes(error.code), `SQLSTATE attendu ${expected.join(' ou ')}, reçu ${error.code} (${error.message})`);
    return true;
  });
}

describe('Schéma PostgreSQL — migrations, contraintes et privilèges', { skip }, () => {
  let ownerUrl;
  let appDb;
  let ownerDb;
  let tempDatabase;

  before(async () => {
    tempDatabase = await createTempDatabase();
    assert.deepEqual(tempDatabase.applied, [
      '001_schema_initial.sql', '002_recherche_sans_accents.sql', '003_verrouillage_comptes.sql', '004_resume_livre.sql',
      '005_style_auteur.sql', '006_listes_souhaits.sql', '007_traitement_souhaits.sql',
      '008_mot_de_passe_provisoire.sql', '009_double_authentification.sql', '010_periodes_emprunt_disjointes.sql',
    ]);
    ownerUrl = tempDatabase.ownerUrl;

    appDb = new pg.Client({ connectionString: tempDatabase.appUrl });
    ownerDb = new pg.Client({ connectionString: ownerUrl });
    await appDb.connect();
    await ownerDb.connect();
  });

  after(async () => {
    await appDb?.end();
    await ownerDb?.end();
    await tempDatabase?.drop();
  });

  describe('Migrations', () => {
    it("sont rejouables : un second passage n'applique rien", async () => {
      assert.deepEqual(await runMigrations(ownerUrl), []);
    });

    it('refusent une migration modifiée après son application', async () => {
      const directory = await mkdtemp(join(tmpdir(), 'migrations-'));
      try {
        await cp(new URL('../../src/db/migrations/', import.meta.url), directory, { recursive: true });
        const file = join(directory, '001_schema_initial.sql');
        await writeFile(file, `${await readFile(file, 'utf8')}\n-- modification\n`);
        await assert.rejects(
          runMigrations(ownerUrl, { directory: pathToFileURL(`${directory}/`) }),
          /modifiée après son application/,
        );
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    });

    it('créent toutes les tables et vues du MLD complété', async () => {
      const { rows } = await appDb.query(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`,
      );
      assert.deepEqual(
        rows.map((row) => row.table_name),
        [
          'associer', 'auteur', 'categorie', 'client', 'code_secours', 'compte', 'concerne', 'ecrit', 'emprunt',
          'exemplaire', 'exemplaire_disponibilite', 'liste_souhaits', 'livre', 'livre_disponibilite', 'reservation',
          'session', 'souhaite', 'suggestions',
        ],
      );
    });
  });

  describe('Privilèges minimaux du rôle applicatif', () => {
    it('ne peut pas créer de table', async () => {
      await rejectsWithCode(appDb.query('CREATE TABLE intrus (id int)'), INSUFFICIENT_PRIVILEGE);
    });

    it('ne peut pas supprimer ni modifier une table', async () => {
      await rejectsWithCode(appDb.query('DROP TABLE livre'), INSUFFICIENT_PRIVILEGE);
      await rejectsWithCode(appDb.query('ALTER TABLE livre ADD COLUMN x int'), INSUFFICIENT_PRIVILEGE);
    });

    it("peut utiliser unaccent (migration 002) mais pas supprimer l'extension", async () => {
      const { rows: [row] } = await appDb.query("SELECT unaccent('Léonie Héliade') AS texte");
      assert.equal(row.texte, 'Leonie Heliade');
      await rejectsWithCode(appDb.query('DROP EXTENSION unaccent'), INSUFFICIENT_PRIVILEGE);
    });

    it("ne peut pas lire l'historique des migrations", async () => {
      await rejectsWithCode(
        appDb.query('SELECT * FROM migration_history.schema_migrations'),
        INSUFFICIENT_PRIVILEGE,
      );
    });
  });

  describe('Données et règles de disponibilité', () => {
    const isbn = '9782070000001';
    let clientId;
    let copyId;

    // Jeu minimal fictif inséré par le rôle applicatif, comme le fera l'API.
    // Pourquoi : prouve aussi que ce rôle a bien les droits d'écriture de lignes.
    before(async () => {
      const { rows: [category] } = await appDb.query(
        "INSERT INTO categorie (libelle) VALUES ('Roman') RETURNING id_categorie",
      );
      await appDb.query("INSERT INTO livre (isbn, titre, id_categorie) VALUES ($1, 'Titre fictif', $2)", [
        isbn,
        category.id_categorie,
      ]);
      const { rows: [client] } = await appDb.query(
        `INSERT INTO client (numero_national_chiffre, numero_national_empreinte, nom, prenom, rue, numero,
                             code_postal, commune, adresse_mail)
         VALUES ('\\x00', repeat('a', 64), 'Fictif', 'Alice', 'Rue Imaginaire', '1', '1000', 'Bruxelles',
                 'alice@example.test')
         RETURNING id_client`,
      );
      clientId = client.id_client;
      const { rows: [copy] } = await appDb.query(
        "INSERT INTO exemplaire (numero_exemplaire, maison_edition, isbn) VALUES (1, 'Éditions Fictives', $1) RETURNING id_exemplaire",
        [isbn],
      );
      copyId = copy.id_exemplaire;
    });

    async function createLoan(date = '2026-12-01') {
      const { rows: [loan] } = await appDb.query(
        'INSERT INTO emprunt (date_emprunt, id_client) VALUES ($1, $2) RETURNING id_emprunt, numero_emprunt',
        [date, clientId],
      );
      return loan;
    }

    async function copyAvailable() {
      const { rows: [row] } = await appDb.query(
        'SELECT disponible FROM exemplaire_disponibilite WHERE id_exemplaire = $1',
        [copyId],
      );
      return row.disponible;
    }

    it("génère un numéro d'emprunt lisible et unique", async () => {
      const first = await createLoan();
      const second = await createLoan();
      assert.match(first.numero_emprunt, /^EMP-\d{8}$/);
      assert.notEqual(first.numero_emprunt, second.numero_emprunt);
    });

    it('interdit deux prêts en cours du même exemplaire', async () => {
      assert.equal(await copyAvailable(), true);
      const first = await createLoan();
      await appDb.query('INSERT INTO concerne (id_emprunt, id_exemplaire) VALUES ($1, $2)', [first.id_emprunt, copyId]);
      assert.equal(await copyAvailable(), false);

      // Pourquoi le 5 : le second prêt suit le retour du premier (même jour
      // permis) ; daté du 1er, il recouvrirait ce retour (migration 010).
      const second = await createLoan('2026-12-05');
      await rejectsWithCode(
        appDb.query('INSERT INTO concerne (id_emprunt, id_exemplaire) VALUES ($1, $2)', [second.id_emprunt, copyId]),
        UNIQUE_VIOLATION,
      );

      // Après le retour, la copie redevient empruntable.
      await appDb.query('UPDATE concerne SET date_retour = $1 WHERE id_emprunt = $2', ['2026-12-05', first.id_emprunt]);
      assert.equal(await copyAvailable(), true);
      await appDb.query('INSERT INTO concerne (id_emprunt, id_exemplaire) VALUES ($1, $2)', [second.id_emprunt, copyId]);
      await appDb.query('UPDATE concerne SET date_retour = $1 WHERE id_emprunt = $2', ['2026-12-06', second.id_emprunt]);
    });

    it("refuse un retour antérieur à la date d'emprunt", async () => {
      const loan = await createLoan('2026-12-10');
      await rejectsWithCode(
        appDb.query('INSERT INTO concerne (id_emprunt, id_exemplaire, date_retour) VALUES ($1, $2, $3)', [
          loan.id_emprunt,
          copyId,
          '2026-12-09',
        ]),
        CHECK_VIOLATION,
      );
    });

    it("refuse de reporter la date d'emprunt après un retour déjà saisi", async () => {
      const loan = await createLoan('2026-12-10');
      await appDb.query('INSERT INTO concerne (id_emprunt, id_exemplaire, date_retour) VALUES ($1, $2, $3)', [
        loan.id_emprunt,
        copyId,
        '2026-12-11',
      ]);
      await rejectsWithCode(
        appDb.query('UPDATE emprunt SET date_emprunt = $1 WHERE id_emprunt = $2', ['2026-12-12', loan.id_emprunt]),
        CHECK_VIOLATION,
      );
    });

    it("refuse une période d'emprunt qui englobe ou recouvre un prêt rendu (migration 010)", async () => {
      // Historique de la copie à ce stade : [01/12 → 05/12], [05/12 → 06/12], [10/12 → 11/12].
      const insertLine = (loan, returnDate = null) => appDb.query(
        'INSERT INTO concerne (id_emprunt, id_exemplaire, date_retour) VALUES ($1, $2, $3)',
        [loan.id_emprunt, copyId, returnDate],
      );
      // Prêt en cours antidaté qui englobe [10/12 → 11/12].
      await rejectsWithCode(insertLine(await createLoan('2026-12-09')), CHECK_VIOLATION);
      // Prêt clôturé qui englobe une période existante.
      await rejectsWithCode(insertLine(await createLoan('2026-11-30'), '2026-12-07'), CHECK_VIOLATION);
      // Chevauchement partiel.
      await rejectsWithCode(insertLine(await createLoan('2026-12-07'), '2026-12-11'), CHECK_VIOLATION);
      // Période libre entre deux prêts : acceptée (bornes du même jour comprises).
      await insertLine(await createLoan('2026-12-06'), '2026-12-10');

      // Corriger après coup la date d'emprunt pour recouvrir le prêt précédent : refusé.
      const { rows: [last] } = await appDb.query(
        "SELECT c.id_emprunt FROM concerne c JOIN emprunt e USING (id_emprunt) WHERE c.id_exemplaire = $1 AND e.date_emprunt = '2026-12-06'",
        [copyId],
      );
      await rejectsWithCode(
        appDb.query('UPDATE emprunt SET date_emprunt = $1 WHERE id_emprunt = $2', ['2026-12-04', last.id_emprunt]),
        CHECK_VIOLATION,
      );
    });

    it("refuse un nouveau prêt d'un livre retiré, mais accepte le retour des copies sorties", async () => {
      const ongoing = await createLoan('2026-12-12');
      await appDb.query('INSERT INTO concerne (id_emprunt, id_exemplaire) VALUES ($1, $2)', [ongoing.id_emprunt, copyId]);
      await appDb.query('UPDATE livre SET retire = true WHERE isbn = $1', [isbn]);

      await appDb.query('UPDATE concerne SET date_retour = $1 WHERE id_emprunt = $2', ['2026-12-13', ongoing.id_emprunt]);
      assert.equal(await copyAvailable(), false, 'une copie de livre retiré ne doit jamais être disponible');

      const refused = await createLoan('2026-12-14');
      await rejectsWithCode(
        appDb.query('INSERT INTO concerne (id_emprunt, id_exemplaire) VALUES ($1, $2)', [refused.id_emprunt, copyId]),
        CHECK_VIOLATION,
      );
      await appDb.query('UPDATE livre SET retire = false WHERE isbn = $1', [isbn]);
    });

    it('empêche la suppression physique d\'un livre ayant des emprunts', async () => {
      await rejectsWithCode(appDb.query('DELETE FROM livre WHERE isbn = $1', [isbn]), RESTRICT_VIOLATIONS);
    });

    it('compte le nombre de copies disponibles par livre', async () => {
      const { rows: [row] } = await appDb.query(
        'SELECT exemplaires_total, exemplaires_disponibles FROM livre_disponibilite WHERE isbn = $1',
        [isbn],
      );
      assert.equal(Number(row.exemplaires_total), 1);
      assert.equal(Number(row.exemplaires_disponibles), 1);
    });

    it('refuse un ISBN mal formé', async () => {
      await rejectsWithCode(
        appDb.query("INSERT INTO livre (isbn, titre, id_categorie) VALUES ('978-2-07', 'X', 1)"),
        CHECK_VIOLATION,
      );
    });

    // Migration 004 : un résumé vide ou fait d'espaces est refusé, NULL accepté.
    it('accepte un résumé absent mais refuse un résumé vide (migration 004)', async () => {
      await appDb.query('UPDATE livre SET resume = NULL WHERE isbn = $1', [isbn]);
      await appDb.query("UPDATE livre SET resume = 'Un résumé fictif.' WHERE isbn = $1", [isbn]);
      await rejectsWithCode(appDb.query("UPDATE livre SET resume = '   ' WHERE isbn = $1", [isbn]), CHECK_VIOLATION);
    });

    // Migration 005 : une description de style vide est refusée, NULL accepté.
    it("accepte un style d'écriture absent mais refuse un style vide (migration 005)", async () => {
      const { rows: [author] } = await appDb.query(
        "INSERT INTO auteur (nom, prenom) VALUES ('Fictif', 'Auteur') RETURNING id_auteur",
      );
      await appDb.query("UPDATE auteur SET style_ecriture = 'Un style fictif.' WHERE id_auteur = $1", [author.id_auteur]);
      await rejectsWithCode(
        appDb.query("UPDATE auteur SET style_ecriture = ' ' WHERE id_auteur = $1", [author.id_auteur]),
        CHECK_VIOLATION,
      );
      await appDb.query('DELETE FROM auteur WHERE id_auteur = $1', [author.id_auteur]);
    });

    it("refuse deux exemplaires portant le même numéro pour un livre", async () => {
      await rejectsWithCode(
        appDb.query("INSERT INTO exemplaire (numero_exemplaire, maison_edition, isbn) VALUES (1, 'Autre', $1)", [isbn]),
        UNIQUE_VIOLATION,
      );
    });

    it('impose la cohérence rôle / fiche client des comptes', async () => {
      await rejectsWithCode(
        appDb.query(
          "INSERT INTO compte (email, mot_de_passe_hash, role, id_client) VALUES ('biblio@example.test', 'hash', 'bibliothecaire', $1)",
          [clientId],
        ),
        CHECK_VIOLATION,
      );
      await rejectsWithCode(
        appDb.query("INSERT INTO compte (email, mot_de_passe_hash, role) VALUES ('client@example.test', 'hash', 'client')"),
        CHECK_VIOLATION,
      );
      await appDb.query(
        "INSERT INTO compte (email, mot_de_passe_hash, role) VALUES ('biblio@example.test', 'hash', 'bibliothecaire')",
      );
    });

    it("refuse un e-mail non normalisé (l'unicité doit ignorer la casse)", async () => {
      await rejectsWithCode(
        appDb.query("INSERT INTO compte (email, mot_de_passe_hash, role) VALUES ('Biblio2@Example.test', 'hash', 'bibliothecaire')"),
        CHECK_VIOLATION,
      );
    });

    it('borne le numéro de demande de suggestion entre 1 et 3', async () => {
      await rejectsWithCode(
        appDb.query('INSERT INTO suggestions (nombre_demande_suggestion, id_client) VALUES (4, $1)', [clientId]),
        CHECK_VIOLATION,
      );
    });

    it('lie une suggestion uniquement à des livres existants', async () => {
      const { rows: [suggestion] } = await appDb.query(
        'INSERT INTO suggestions (nombre_demande_suggestion, id_client) VALUES (1, $1) RETURNING id_suggestion',
        [clientId],
      );
      await appDb.query('INSERT INTO associer (id_suggestion, isbn) VALUES ($1, $2)', [suggestion.id_suggestion, isbn]);
      await rejectsWithCode(
        appDb.query('INSERT INTO associer (id_suggestion, isbn) VALUES ($1, $2)', [suggestion.id_suggestion, '9780000000000']),
        FOREIGN_KEY_VIOLATION,
      );

      // La purge d'une suggestion emporte ses liens (conservation, ADR-006).
      await appDb.query('DELETE FROM suggestions WHERE id_suggestion = $1', [suggestion.id_suggestion]);
      const { rowCount } = await appDb.query('SELECT 1 FROM associer WHERE id_suggestion = $1', [suggestion.id_suggestion]);
      assert.equal(rowCount, 0);
    });

    // Listes de souhaits (migration 006) : la base borne la liste à 10 rangs,
    // refuse deux livres au même rang et un livre inexistant ; supprimer la
    // liste (purge) emporte ses livres.
    it('borne une liste de souhaits et emporte ses livres à sa suppression', async () => {
      const { rows: [list] } = await appDb.query(
        'INSERT INTO liste_souhaits (id_client) VALUES ($1) RETURNING id_liste, date_heure',
        [clientId],
      );
      assert.ok(list.date_heure instanceof Date, 'date et heure posées par la base');
      await appDb.query('INSERT INTO souhaite (id_liste, isbn, rang) VALUES ($1, $2, 1)', [list.id_liste, isbn]);
      await rejectsWithCode(
        appDb.query('INSERT INTO souhaite (id_liste, isbn, rang) VALUES ($1, $2, 11)', [list.id_liste, '9780000000000']),
        CHECK_VIOLATION,
      );
      await rejectsWithCode(
        appDb.query('INSERT INTO souhaite (id_liste, isbn, rang) VALUES ($1, $2, 2)', [list.id_liste, '9780000000000']),
        FOREIGN_KEY_VIOLATION,
      );
      await appDb.query('DELETE FROM liste_souhaits WHERE id_liste = $1', [list.id_liste]);
      const { rowCount } = await appDb.query('SELECT 1 FROM souhaite WHERE id_liste = $1', [list.id_liste]);
      assert.equal(rowCount, 0);
    });
  });

  it('possède les index utiles aux requêtes et aux règles métier', async () => {
    const { rows } = await ownerDb.query("SELECT indexname FROM pg_indexes WHERE schemaname = 'public'");
    const indexes = rows.map((row) => row.indexname);
    for (const expected of [
      'concerne_un_pret_en_cours_par_exemplaire',
      'suggestions_client_date_idx',
      'emprunt_id_client_idx',
      'livre_id_categorie_idx',
      'session_expire_idx',
      'liste_souhaits_date_idx',
      'liste_souhaits_client_date_idx',
      'souhaite_isbn_idx',
      'liste_souhaits_en_attente_idx',
      'reservation_une_en_cours_par_exemplaire',
      'reservation_client_idx',
    ]) {
      assert.ok(indexes.includes(expected), `index manquant : ${expected}`);
    }
  });
});
