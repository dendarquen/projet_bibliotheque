// Enregistrement d'un emprunt : choix du client, du livre, puis de l'exemplaire.
//
// Comment : trois étapes sur une même page ; chaque recherche interroge l'API
// (clients, catalogue, exemplaires). Par défaut, l'API prend le premier
// exemplaire disponible ; le bibliothécaire peut aussi désigner la copie qu'il
// a en main (seules les copies disponibles sont proposées).
// Pourquoi l'API reste juge : entre l'affichage et l'envoi, une autre personne
// peut emprunter la même copie ; l'API répond alors 409, affiché tel quel.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchCopies } from '../../api/catalogAdminApi.js';
import { fetchBooks } from '../../api/catalogApi.js';
import { fetchClients } from '../../api/clientsApi.js';
import { createLoan } from '../../api/loansApi.js';
import { ErrorMessage } from '../../components/ErrorMessage.jsx';
import { fieldA11y, FieldError, fieldErrorsOf } from '../../components/FormField.jsx';
import { PATHS } from '../../paths.js';
import { todayIso } from '../../utils/dates.js';

// Petite recherche réutilisée pour les clients et les livres.
// Pourquoi type=button + Entrée : un seul formulaire (celui de l'emprunt).
function SearchPicker({ id, label, search, describe, onPick }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);

  async function run() {
    setError(null);
    try {
      setResults(await search(query));
    } catch (caught) {
      setError(caught.message);
    }
  }

  return (
    <div className="search-picker">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="search" maxLength={100} value={query} autoComplete="off"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            run();
          }
        }} />
      <button type="button" onClick={run}>Chercher</button>
      {error && <p className="field-error">{error}</p>}
      {results && (
        <ul aria-label={`Résultats : ${label}`}>
          {results.length === 0 && <li>Aucun résultat.</li>}
          {results.map((item) => (
            <li key={item.key}>
              {describe(item)}{' '}
              <button type="button" onClick={() => onPick(item)}>
                Choisir {describe(item)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function NewLoanPage() {
  const [client, setClient] = useState(null);
  const [book, setBook] = useState(null);
  const [copies, setCopies] = useState(null);
  const [copyId, setCopyId] = useState('');
  const [loanDate, setLoanDate] = useState(todayIso());
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(null);
  const fields = fieldErrorsOf(error);

  async function pickBook(picked) {
    setBook(picked);
    setCopyId('');
    setCopies(null);
    try {
      setCopies((await fetchCopies(picked.isbn)).items.filter((copy) => copy.available));
    } catch (caught) {
      setError(caught);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const line = await createLoan({
        isbn: book.isbn,
        clientId: client.id,
        loanDate,
        ...(copyId && { copyId }),
      });
      setDone(line);
    } catch (caught) {
      setError(caught);
    } finally {
      setPending(false);
    }
  }

  function restart() {
    setDone(null);
    setBook(null);
    setCopies(null);
    setCopyId('');
  }

  if (done) {
    return (
      <section>
        <h1>Emprunt enregistré</h1>
        <p role="status" className="notice">
          Emprunt {done.number} : « {done.title} », exemplaire n° {done.copyNumber}, pour {done.client.firstName}{' '}
          {done.client.lastName}.
        </p>
        <p>
          <button type="button" onClick={restart}>Enregistrer un autre emprunt pour ce client</button>{' '}
          <Link to={PATHS.librarianLoans}>Voir les emprunts</Link>
        </p>
      </section>
    );
  }

  return (
    <section>
      <p>
        <Link to={PATHS.librarianLoans}>Retour aux emprunts</Link>
      </p>
      <h1>Enregistrer un emprunt</h1>
      <form className="entity-form" onSubmit={handleSubmit} noValidate>
        {error && <ErrorMessage>{error.message}</ErrorMessage>}

        <fieldset>
          <legend>1. Client</legend>
          {client ? (
            <p>
              {client.lastName} {client.firstName} ({client.email}){' '}
              <button type="button" onClick={() => setClient(null)}>Changer de client</button>
            </p>
          ) : (
            <SearchPicker
              id="loan-client-search"
              label="Nom, e-mail ou numéro national du client"
              search={async (q) => (await fetchClients({ q, pageSize: 10 })).items.map((item) => ({ ...item, key: item.id }))}
              describe={(item) => `${item.lastName} ${item.firstName}`}
              onPick={setClient}
            />
          )}
          <FieldError id="loan-client" error={fields.clientId} />
        </fieldset>

        <fieldset>
          <legend>2. Livre</legend>
          {book ? (
            <p>
              « {book.title} » ({book.isbn}){' '}
              <button type="button" onClick={() => { setBook(null); setCopies(null); }}>Changer de livre</button>
            </p>
          ) : (
            <SearchPicker
              id="loan-book-search"
              label="Titre ou auteur du livre"
              search={async (q) => (await fetchBooks({ q, pageSize: 10 })).items.map((item) => ({ ...item, key: item.isbn }))}
              describe={(item) => `${item.title} (${item.available ? 'disponible' : 'indisponible'})`}
              onPick={pickBook}
            />
          )}
          <FieldError id="loan-book" error={fields.isbn} />
        </fieldset>

        {book && copies && (
          <fieldset>
            <legend>3. Exemplaire</legend>
            {copies.length === 0 ? (
              <p>Aucun exemplaire de ce livre n'est disponible.</p>
            ) : (
              <div className="form-field">
                <label htmlFor="loan-copy">Exemplaire</label>
                <select id="loan-copy" value={copyId} onChange={(event) => setCopyId(event.target.value)}
                  {...fieldA11y('loan-copy', fields.copyId)}>
                  <option value="">Premier exemplaire disponible</option>
                  {copies.map((copy) => (
                    <option key={copy.id} value={copy.id}>
                      n° {copy.copyNumber} — {copy.publisher}
                    </option>
                  ))}
                </select>
                <FieldError id="loan-copy" error={fields.copyId} />
              </div>
            )}
          </fieldset>
        )}

        <div className="form-field">
          <label htmlFor="loan-date">Date d'emprunt</label>
          <input id="loan-date" type="date" value={loanDate} max={todayIso()}
            onChange={(event) => setLoanDate(event.target.value)} {...fieldA11y('loan-date', fields.loanDate)} />
          <FieldError id="loan-date" error={fields.loanDate} />
        </div>

        <button type="submit" disabled={pending || !client || !book || copies?.length === 0}>
          {pending ? 'Enregistrement…' : "Enregistrer l'emprunt"}
        </button>
      </form>
    </section>
  );
}
