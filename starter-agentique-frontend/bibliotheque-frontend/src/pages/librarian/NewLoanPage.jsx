// Enregistrement d'un emprunt : choix du client, du livre, puis de l'exemplaire.
//
// Comment : trois étapes sur une même page ; chaque recherche interroge l'API
// (clients, catalogue, exemplaires). Par défaut, l'API prend le premier
// exemplaire disponible ; le bibliothécaire peut aussi désigner la copie qu'il
// a en main (seules les copies disponibles sont proposées).
// Pourquoi l'API reste juge : entre l'affichage et l'envoi, une autre personne
// peut emprunter la même copie ; l'API répond alors 409, affiché tel quel.
// Client déjà choisi (?client=<id>, depuis sa fiche ou son inscription) : il
// est relu auprès de l'API, la recherche de client est sautée.
// Après l'enregistrement, un encadré propose les suites (autre livre pour ce
// client, sa fiche, emprunt pour un autre client, liste des emprunts).
// Lot C (2026-12-17) : « Annuler » ramène aux emprunts ; un livre (ou un
// client cherché à la main) choisi mais pas enregistré déclenche un
// avertissement avant de quitter ; focus sur le premier champ refusé.

import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { fetchCopies } from '../../api/catalogAdminApi.js';
import { fetchBooks } from '../../api/catalogApi.js';
import { fetchClient, fetchClients } from '../../api/clientsApi.js';
import { createLoan } from '../../api/loansApi.js';
import { ErrorMessage } from '../../components/ErrorMessage.jsx';
import { SearchField } from '../../components/SearchField.jsx';
import { SuccessPanel } from '../../components/SuccessPanel.jsx';
import { fieldA11y, FieldError, fieldErrorsOf, focusFirstInvalid } from '../../components/FormField.jsx';
import { useUnsavedChangesGuard } from '../../hooks/useUnsavedChangesGuard.js';
import { librarianClientPath, PATHS } from '../../paths.js';
import { todayIso } from '../../utils/dates.js';

// Petite recherche réutilisée pour les clients et les livres : résultats
// pendant la frappe (SearchField), Entrée cherche sans envoyer l'emprunt.
// Pourquoi ignorer une réponse dépassée : si l'on tape vite, une réponse
// ancienne arrivée en retard ne doit pas remplacer la plus récente.
function SearchPicker({ id, label, search, describe, onPick }) {
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const lastQuery = useRef('');

  async function run(query) {
    lastQuery.current = query;
    setError(null);
    // Champ vidé : plus de résultats affichés (rien à choisir).
    if (!query) {
      setResults(null);
      return;
    }
    try {
      const found = await search(query);
      if (lastQuery.current === query) setResults(found);
    } catch (caught) {
      if (lastQuery.current === query) setError(caught.message);
    }
  }

  return (
    <div className="search-picker">
      <SearchField id={id} label={label} onSearch={run} />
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

const plural = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;

export function NewLoanPage() {
  const [searchParams] = useSearchParams();
  const presetClientId = searchParams.get('client');
  const navigate = useNavigate();
  const [client, setClient] = useState(null);
  const [presetError, setPresetError] = useState(null);
  const [book, setBook] = useState(null);
  const [copies, setCopies] = useState(null);
  const [copyId, setCopyId] = useState('');
  const [loanDate, setLoanDate] = useState(todayIso());
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(null);
  const fields = fieldErrorsOf(error);
  const form = useRef(null);
  // Saisie en cours : un livre choisi, ou un client cherché à la main (un
  // client venu de l'adresse n'est pas une saisie à perdre).
  useUnsavedChangesGuard(!done && (Boolean(book) || (Boolean(client) && !presetClientId)));

  useEffect(() => {
    if (error) focusFirstInvalid(form.current);
  }, [error]);

  // Client transmis dans l'adresse : relu auprès de l'API (l'identifiant seul
  // ne suffit pas à l'afficher, et un identifiant périmé doit être signalé).
  useEffect(() => {
    if (!presetClientId) return undefined;
    const controller = new AbortController();
    setPresetError(null);
    fetchClient(presetClientId, { signal: controller.signal })
      .then(setClient)
      .catch((caught) => {
        if (caught?.name === 'AbortError') return;
        setPresetError(caught.status === 404 ? 'Client introuvable : recherchez-le ci-dessous.' : caught.message);
      });
    return () => controller.abort();
  }, [presetClientId]);

  // Copies proposées au choix : les libres. Les réservées sont seulement
  // comptées (elles ne sont pas « libres », mais l'une peut être celle du client).
  const availableCopies = copies ? copies.filter((copy) => copy.available) : [];
  const reservedCount = copies ? copies.filter((copy) => copy.reserved).length : 0;
  const noCopyAtAll = availableCopies.length === 0 && reservedCount === 0;

  async function pickBook(picked) {
    setBook(picked);
    setCopyId('');
    setCopies(null);
    try {
      // Toutes les copies sont gardées : les réservées (liste de souhaits
      // actée) ne sont pas proposées au choix, mais elles peuvent revenir au
      // client titulaire (voir plus bas).
      setCopies((await fetchCopies(picked.isbn)).items);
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

  // Autre client : on repart d'un formulaire vide, sans le client de l'adresse.
  function restartForAnotherClient() {
    restart();
    setClient(null);
    if (presetClientId) navigate(PATHS.librarianNewLoan, { replace: true });
  }

  if (done) {
    return (
      <section>
        <h1>Enregistrer un emprunt</h1>
        <SuccessPanel
          id="loan-done-title"
          title="Emprunt enregistré"
          actions={[
            { onClick: restart, label: 'Prêter un autre livre à ce client' },
            { to: librarianClientPath(done.client.id), label: 'Voir la fiche du client' },
            { onClick: restartForAnotherClient, label: 'Nouvel emprunt pour un autre client' },
            { to: PATHS.librarianLoans, label: 'Voir tous les emprunts' },
          ]}
        >
          <p>
            Emprunt {done.number} : « {done.title} », exemplaire n° {done.copyNumber}, pour {done.client.firstName}{' '}
            {done.client.lastName}.
          </p>
        </SuccessPanel>
      </section>
    );
  }

  return (
    <section>
      <h1>Enregistrer un emprunt</h1>
      <form className="entity-form" onSubmit={handleSubmit} noValidate ref={form}>
        {error && <ErrorMessage>{error.message}</ErrorMessage>}

        <fieldset>
          <legend>1. Client</legend>
          {presetError && <ErrorMessage>{presetError}</ErrorMessage>}
          {presetClientId && !client && !presetError ? (
            <p role="status">Chargement du client…</p>
          ) : client ? (
            <p>
              {client.lastName} {client.firstName} ({client.email}){' '}
              <button type="button" onClick={() => setClient(null)}>Changer de client</button>
            </p>
          ) : (
            <SearchPicker
              id="loan-client-search"
              label="Nom, e-mail ou numéro de Registre National du client"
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
            {/* Pourquoi laisser le choix au serveur quand des copies sont
                réservées : l'écran ne sait pas pour quel client ; l'API prend
                d'office l'exemplaire réservé du client choisi, et refuse (409)
                de prêter celui d'un autre client. */}
            {reservedCount > 0 && (
              <p className="form-note">
                {plural(reservedCount, 'exemplaire')} réservé{reservedCount > 1 ? 's' : ''} pour des listes de
                souhaits. Si ce client a une réservation sur ce livre, laissez « Premier exemplaire disponible » : son
                exemplaire réservé est pris en priorité.
              </p>
            )}
            {availableCopies.length === 0 && reservedCount === 0 ? (
              <p>Aucun exemplaire de ce livre n'est disponible.</p>
            ) : (
              <div className="form-field">
                <label htmlFor="loan-copy">Exemplaire</label>
                <select id="loan-copy" value={copyId} onChange={(event) => setCopyId(event.target.value)}
                  {...fieldA11y('loan-copy', fields.copyId)}>
                  <option value="">Premier exemplaire disponible</option>
                  {availableCopies.map((copy) => (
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

        <div className="form-actions">
          <button type="submit" disabled={pending || !client || !book || (copies && noCopyAtAll)}>
            {pending ? 'Enregistrement…' : "Enregistrer l'emprunt"}
          </button>
          <Link to={PATHS.librarianLoans}>Annuler</Link>
        </div>
      </form>
    </section>
  );
}
