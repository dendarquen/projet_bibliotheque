// Encadré de confirmation après une création (livre, client, emprunt…),
// suivi des actions possibles ensuite.
//
// Comment : un titre (qui reçoit le focus à l'affichage), un message, puis une
// liste d'actions ; chaque action est soit un lien (`to`), soit un bouton
// (`onClick`). La première action est mise en avant (suite la plus probable).
// Pourquoi un composant commun : chaque création se conclut de la même façon
// partout ; l'utilisateur n'a pas à réapprendre où chercher la suite.
// Pourquoi déplacer le focus : le lecteur d'écran annonce la réussite, et le
// clavier arrive directement sur les choix suivants.

import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

export function SuccessPanel({ id, title, children, actions }) {
  const heading = useRef(null);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <section className="notice success-panel" aria-labelledby={id}>
      <h2 id={id} tabIndex={-1} ref={heading}>
        {title}
      </h2>
      {children}
      <ul className="success-panel-actions" aria-label="Et ensuite ?">
        {actions.map((action, index) => (
          <li key={action.label}>
            {action.to ? (
              <Link to={action.to} className={index === 0 ? 'button-link' : undefined}>
                {action.label}
              </Link>
            ) : (
              <button type="button" onClick={action.onClick} className={index === 0 ? 'button-primary' : undefined}>
                {action.label}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
