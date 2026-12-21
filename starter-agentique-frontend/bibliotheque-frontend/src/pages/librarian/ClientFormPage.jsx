// Inscription (/gestion/clients/nouveau) ou fiche (/gestion/clients/:id)
// d'un client, avec ses emprunts.
//
// Fiche (décision du 2026-12-17) : d'abord un résumé lisible et les actions
// du comptoir (« Prêter un livre à ce client », « Modifier les coordonnées »),
// puis ses emprunts. Le formulaire de modification ne s'ouvre qu'à la demande.
// Pourquoi : au comptoir, on consulte une fiche pour prêter ou voir les
// emprunts bien plus souvent que pour corriger une adresse ; un formulaire
// toujours ouvert noie l'information et expose à une modification involontaire.
//
// Pourquoi rester sur la page après l'inscription : le mot de passe provisoire
// n'est renvoyé qu'UNE fois par l'API (décision du 2026-12-15) ; il est affiché
// ici, à remettre au client, puis disparaît dès qu'on quitte l'écran (il n'est
// conservé que dans l'état de ce composant, jamais dans le navigateur).
//
// Réinitialisation au guichet (décision du 2026-12-21, audit OWASP 7.4) :
// « Réinitialiser le mot de passe » (confirmation en deux temps) remet au
// client un nouveau mot de passe provisoire, affiché ici une seule fois, comme
// à l'inscription. Il expire après 7 jours et doit être changé à la première
// connexion ; l'ancien mot de passe et les sessions du client sont annulés.

import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { createClient, fetchClient, resetClientPassword, updateClient } from '../../api/clientsApi.js';
import { ConfirmButton } from '../../components/ConfirmButton.jsx';
import { ErrorMessage } from '../../components/ErrorMessage.jsx';
import { SuccessPanel } from '../../components/SuccessPanel.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { librarianClientPath, newLoanForClientPath, PATHS } from '../../paths.js';
import { ClientForm } from './ClientForm.jsx';
import { LoanLinesTable } from './LoanLinesTable.jsx';
import { formatDateTime } from '../../utils/dates.js';

// Date d'inscription (instant ISO renvoyé par l'API) en date locale.
const formatInstantDate = (iso) => new Intl.DateTimeFormat('fr-BE').format(new Date(iso));

// Mot de passe provisoire à remettre au client (inscription ou réinitialisation).
function TemporaryPassword({ password, expiresAt }) {
  return (
    <div className="credentials">
      <p>
        Mot de passe provisoire, à remettre au client : <code className="secret">{password}</code>
      </p>
      <p>
        Valable jusqu'au {formatDateTime(expiresAt)}. Le client devra choisir son propre mot de passe à sa première
        connexion. Il ne sera plus jamais affiché : notez-le ou remettez-le maintenant.
      </p>
    </div>
  );
}

function ClientSummary({ client }) {
  return (
    <dl className="summary-list">
      <div>
        <dt>Adresse e-mail</dt>
        <dd>{client.email}</dd>
      </div>
      <div>
        <dt>Adresse</dt>
        <dd>
          {client.street} {client.number}, {client.postalCode} {client.city}
        </dd>
      </div>
      <div>
        <dt>Registre National</dt>
        <dd>{client.maskedNationalNumber}</dd>
      </div>
      <div>
        <dt>Inscrit le</dt>
        <dd>{formatInstantDate(client.createdAt)}</dd>
      </div>
    </dl>
  );
}

function ClientDetail({ id }) {
  const client = useApiData((signal) => fetchClient(id, { signal }), [id]);
  const [editingOpen, setEditingOpen] = useState(false);
  const [notice, setNotice] = useState(null);
  const [reset, setReset] = useState(null);
  const [resetError, setResetError] = useState(null);
  const editButton = useRef(null);

  if (client.status === 'error') {
    return (
      <section>
        <ErrorMessage>{client.error.status === 404 ? 'Client introuvable.' : client.error.message}</ErrorMessage>
      </section>
    );
  }
  if (!client.data) return <p role="status">Chargement…</p>;

  // Fermer le formulaire rend le focus au bouton qui l'a ouvert : le clavier
  // ne se retrouve pas « perdu » en haut de la page.
  async function resetPassword() {
    setNotice(null);
    setResetError(null);
    try {
      setReset(await resetClientPassword(id));
    } catch (error) {
      setResetError(error.message);
    }
  }

  function closeEditing() {
    setEditingOpen(false);
    requestAnimationFrame(() => editButton.current?.focus());
  }

  return (
    <section>
      <h1>
        {client.data.firstName} {client.data.lastName}
      </h1>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      <div className="summary-card">
        <ClientSummary client={client.data} />
        <div className="inline-actions">
          <Link to={newLoanForClientPath(id)} className="button-link">
            Prêter un livre à ce client
          </Link>
          <button
            type="button"
            ref={editButton}
            aria-expanded={editingOpen}
            aria-controls="client-edit"
            onClick={() => {
              setNotice(null);
              setEditingOpen((open) => !open);
            }}
          >
            Modifier les coordonnées
          </button>
          <ConfirmButton variant="primary" label="Réinitialiser le mot de passe" confirmLabel="Confirmer la réinitialisation"
            onConfirm={resetPassword} />
        </div>
      </div>

      {resetError && <ErrorMessage>{resetError}</ErrorMessage>}
      {reset && (
        <section className="notice" aria-labelledby="reset-title">
          <h2 id="reset-title">Mot de passe réinitialisé</h2>
          <p>L'ancien mot de passe ne fonctionne plus et les sessions ouvertes du client ont été fermées.</p>
          <TemporaryPassword password={reset.temporaryPassword} expiresAt={reset.temporaryPasswordExpiresAt} />
          <button type="button" onClick={() => setReset(null)}>J'ai remis le mot de passe, masquer</button>
        </section>
      )}

      {editingOpen && (
        <section id="client-edit" aria-labelledby="client-edit-title">
          <h2 id="client-edit-title">Modifier les coordonnées</h2>
          <ClientForm
            initialClient={client.data}
            submitLabel="Enregistrer les modifications"
            onCancel={closeEditing}
            onSubmit={async (values) => {
              await updateClient(id, values);
              client.reload();
              setNotice('Modifications enregistrées.');
              closeEditing();
            }}
          />
        </section>
      )}

      <section aria-labelledby="client-loans-title">
        <h2 id="client-loans-title">Emprunts du client</h2>
        <LoanLinesTable clientId={id} />
      </section>
    </section>
  );
}

function NewClient() {
  const [created, setCreated] = useState(null);
  // Nouvelle clé = formulaire vierge pour « Inscrire un autre client ».
  const [formVersion, setFormVersion] = useState(0);

  function registerAnother() {
    setCreated(null);
    setFormVersion((version) => version + 1);
  }

  if (created) {
    const { client, temporaryPassword, temporaryPasswordExpiresAt } = created;
    return (
      <section>
        <h1>Inscrire un client</h1>
        <SuccessPanel
          id="created-title"
          title="Client inscrit"
          actions={[
            { to: newLoanForClientPath(client.id), label: 'Prêter un livre à ce client' },
            { to: librarianClientPath(client.id), label: 'Ouvrir la fiche du client' },
            { onClick: registerAnother, label: 'Inscrire un autre client' },
            { to: PATHS.librarianClients, label: 'Retour à la liste des clients' },
          ]}
        >
          <p>
            Compte créé pour {client.firstName} {client.lastName} ({client.email}).
          </p>
          <TemporaryPassword password={temporaryPassword} expiresAt={temporaryPasswordExpiresAt} />
        </SuccessPanel>
      </section>
    );
  }

  return (
    <section>
      <h1>Inscrire un client</h1>
      <ClientForm
        key={formVersion}
        submitLabel="Inscrire le client"
        cancelTo={PATHS.librarianClients}
        onSubmit={async (values) => setCreated(await createClient(values))}
      />
    </section>
  );
}

export function ClientFormPage() {
  const { id } = useParams();
  // key : changer de client remonte la fiche (formulaire fermé, avis effacé).
  return id === undefined ? <NewClient /> : <ClientDetail key={id} id={id} />;
}
