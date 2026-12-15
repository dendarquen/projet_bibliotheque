// Inscription (/gestion/clients/nouveau) ou fiche (/gestion/clients/:id)
// d'un client, avec ses emprunts.
//
// Pourquoi rester sur la page après l'inscription : le mot de passe provisoire
// n'est renvoyé qu'UNE fois par l'API (décision du 2026-12-15) ; il est affiché
// ici, à remettre au client, puis disparaît dès qu'on quitte l'écran (il n'est
// conservé que dans l'état de ce composant, jamais dans le navigateur).

import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { createClient, fetchClient, updateClient } from '../../api/clientsApi.js';
import { ErrorMessage } from '../../components/ErrorMessage.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { librarianClientPath, PATHS } from '../../paths.js';
import { ClientForm } from './ClientForm.jsx';
import { LoanLinesTable } from './LoanLinesTable.jsx';

function CreatedClient({ result }) {
  return (
    <section className="credentials" aria-labelledby="created-title">
      <h2 id="created-title">Client inscrit</h2>
      <p>
        Compte créé pour {result.client.firstName} {result.client.lastName} ({result.client.email}).
      </p>
      <p>
        Mot de passe provisoire, à remettre au client : <code className="secret">{result.temporaryPassword}</code>
      </p>
      <p>Il ne sera plus jamais affiché : notez-le ou remettez-le maintenant.</p>
      <p>
        <Link to={librarianClientPath(result.client.id)}>Ouvrir la fiche du client</Link>
      </p>
    </section>
  );
}

export function ClientFormPage() {
  const { id } = useParams();
  const editing = id !== undefined;
  const client = useApiData(
    (signal) => (editing ? fetchClient(id, { signal }) : Promise.resolve(null)),
    [id],
  );
  const [created, setCreated] = useState(null);
  const [notice, setNotice] = useState(null);

  if (client.status === 'error') {
    return (
      <section>
        <ErrorMessage>{client.error.status === 404 ? 'Client introuvable.' : client.error.message}</ErrorMessage>
        <Link to={PATHS.librarianClients}>Retour à la liste des clients</Link>
      </section>
    );
  }
  if (editing && !client.data) return <p role="status">Chargement…</p>;

  if (created) return <CreatedClient result={created} />;

  return (
    <section>
      <p>
        <Link to={PATHS.librarianClients}>Retour à la liste des clients</Link>
      </p>
      <h1>{editing ? `${client.data.firstName} ${client.data.lastName}` : 'Inscrire un client'}</h1>
      {notice && <p role="status" className="notice">{notice}</p>}
      <ClientForm
        key={id ?? 'nouveau'}
        initialClient={client.data}
        submitLabel={editing ? 'Enregistrer les modifications' : 'Inscrire le client'}
        onSubmit={async (values) => {
          setNotice(null);
          if (editing) {
            await updateClient(id, values);
            client.reload();
            setNotice('Modifications enregistrées.');
          } else {
            setCreated(await createClient(values));
          }
        }}
      />
      {editing && (
        <section aria-labelledby="client-loans-title">
          <h2 id="client-loans-title">Emprunts du client</h2>
          <LoanLinesTable clientId={id} />
        </section>
      )}
    </section>
  );
}
