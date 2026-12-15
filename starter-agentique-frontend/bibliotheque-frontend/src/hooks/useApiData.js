// Chargement de données depuis l'API pour un écran.
//
// Comment : `load(signal)` est appelé au montage et quand `deps` changent ;
// l'état passe par loading → ready (data) ou error. `reload()` relance le
// chargement, par exemple après une modification.
// Pourquoi annuler la requête précédente : une réponse ancienne arrivée en
// retard ne doit pas écraser la plus récente.
// Pourquoi garder les anciennes données pendant un rechargement : la liste ne
// disparaît pas à chaque enregistrement (pas de « clignotement »).

import { useCallback, useEffect, useState } from 'react';

export function useApiData(load, deps) {
  const [state, setState] = useState({ status: 'loading' });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ status: 'loading', data: previous.data }));
    load(controller.signal)
      .then((data) => setState({ status: 'ready', data }))
      .catch((error) => {
        if (error?.name !== 'AbortError') setState({ status: 'error', error });
      });
    return () => controller.abort();
    // `load` est recréé à chaque rendu : seules `deps` et `version` comptent.
  }, [...deps, version]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  return { ...state, reload };
}
