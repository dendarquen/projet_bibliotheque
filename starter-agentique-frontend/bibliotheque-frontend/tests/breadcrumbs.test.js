// Tests de la construction du fil d'Ariane (src/navigation/breadcrumbs.js).

import { describe, expect, it } from 'vitest';
import { breadcrumbTrail } from '../src/navigation/breadcrumbs.js';

const labels = (pathname) => breadcrumbTrail(pathname).map((item) => item.label).join(' › ');

describe('breadcrumbTrail', () => {
  it('remonte de la page courante jusqu\'à l\'accueil', () => {
    expect(breadcrumbTrail('/gestion/livres/9791099999011')).toEqual([
      { path: '/', label: 'Accueil' },
      { path: '/gestion', label: 'Gestion' },
      { path: '/gestion/livres', label: 'Livres' },
      { path: '/gestion/livres/9791099999011', label: 'Modifier un livre' },
    ]);
  });

  it('distingue « nouveau » d\'un identifiant, et ignore la barre oblique finale', () => {
    expect(labels('/gestion/clients/nouveau')).toBe('Accueil › Gestion › Clients › Inscrire un client');
    expect(labels('/gestion/clients/0f8c3e2a-0000-4000-8000-000000000001')).toBe('Accueil › Gestion › Clients › Fiche du client');
    expect(labels('/mon-espace/recommandations/')).toBe('Accueil › Mon espace › Mes recommandations');
  });

  it('l\'accueil seul pour la page d\'accueil ; « Page introuvable » pour une adresse inconnue', () => {
    expect(labels('/')).toBe('Accueil');
    expect(labels('/nimporte/quoi')).toBe('Accueil › Page introuvable');
  });

  it('n\'affiche jamais un nom tiré de l\'URL (libellés fixes)', () => {
    expect(labels('/catalogue/%3Cscript%3E')).toBe('Accueil › Catalogue › Fiche du livre');
    expect(labels('/catalogue/auteurs/%3Cscript%3E')).toBe("Accueil › Catalogue › Fiche de l'auteur");
  });
});
