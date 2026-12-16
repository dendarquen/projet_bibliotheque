// Tests de la logique du lien « Retour » (src/navigation/backNavigation.js),
// sans navigateur : on rejoue des parcours et on vérifie la destination.

import { describe, expect, it } from 'vitest';
import { backTarget, createHistoryTracker, pageLabel, parentPath, recordLocation } from '../src/navigation/backNavigation.js';

function journey(steps) {
  const tracker = createHistoryTracker();
  steps.forEach(([key, pathname, type = 'PUSH', search = '']) => recordLocation(tracker, { key, pathname, search }, type));
  return (key) => backTarget(tracker, key);
}

describe('backNavigation', () => {
  it('connaît chaque page de l\'application, et retombe sur l\'accueil pour une adresse inconnue', () => {
    expect(pageLabel('/gestion/livres/nouveau')).toBe('Ajouter un livre');
    expect(pageLabel('/gestion/livres/9791099999011')).toBe('Modifier un livre');
    expect(pageLabel('/gestion/clients/')).toBe('Clients');
    expect(parentPath('/gestion/emprunts/nouveau')).toBe('/gestion/emprunts');
    expect(parentPath('/')).toBeNull();
    expect(pageLabel('/nimporte/quoi')).toBe('Page précédente');
    expect(parentPath('/nimporte/quoi')).toBe('/');
  });

  it('ramène à la page appelante en reculant d\'un pas', () => {
    const target = journey([['a', '/mon-espace/recommandations', 'POP'], ['b', '/catalogue/9791099999011']]);
    expect(target('b')).toEqual({ href: '/mon-espace/recommandations', label: 'Mes recommandations', delta: -1 });
  });

  it('arrivée directe : page parente (lien simple), et rien sur l\'accueil', () => {
    expect(journey([['a', '/gestion/livres/nouveau', 'POP']])('a')).toEqual({ href: '/gestion/livres', label: 'Livres', delta: null });
    expect(journey([['a', '/', 'POP']])('a')).toBeNull();
  });

  it('ignore les changements de filtre ou de page sur la même page', () => {
    const target = journey([
      ['a', '/', 'POP'],
      ['b', '/catalogue'],
      ['c', '/catalogue', 'PUSH', '?category=2'],
      ['d', '/catalogue', 'PUSH', '?category=2&page=2'],
      ['e', '/catalogue/9791099999042'],
    ]);
    // Depuis le catalogue filtré : retour à l'accueil, 3 pas en arrière.
    expect(target('d')).toEqual({ href: '/', label: 'Accueil', delta: -3 });
    // Depuis le livre : retour au catalogue TEL QU'IL ÉTAIT (filtre et page).
    expect(target('e')).toEqual({ href: '/catalogue?category=2&page=2', label: 'Catalogue', delta: -1 });
  });

  it('une redirection (REPLACE) hérite de la page appelante de la page remplacée', () => {
    // Visiteur sur le catalogue → /gestion → redirigé vers la connexion → connecté → /gestion.
    const target = journey([
      ['a', '/catalogue', 'POP'],
      ['b', '/gestion'],
      ['c', '/connexion', 'REPLACE'],
      ['d', '/gestion', 'REPLACE'],
    ]);
    expect(target('c')).toEqual({ href: '/catalogue', label: 'Catalogue', delta: -1 });
    expect(target('d')).toEqual({ href: '/catalogue', label: 'Catalogue', delta: -1 });
  });

  it('page jamais vue atteinte par l\'historique (après rechargement) : page parente', () => {
    const target = journey([['a', '/gestion/clients/nouveau', 'POP'], ['b', '/gestion/livres/nouveau', 'POP']]);
    expect(target('b')).toEqual({ href: '/gestion/livres', label: 'Livres', delta: null });
  });

  it('n\'utilise jamais une adresse venant de l\'URL comme destination de secours', () => {
    // Même avec un paramètre qui ressemble à une redirection, la destination
    // reste la page parente fixe.
    const target = journey([['a', '/catalogue', 'POP', '?retour=https://exemple.invalid']]);
    expect(target('a')).toEqual({ href: '/', label: 'Accueil', delta: null });
  });
});
