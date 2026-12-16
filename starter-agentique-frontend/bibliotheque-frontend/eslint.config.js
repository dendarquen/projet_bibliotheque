// Analyse statique du frontend (ESLint 9, configuration « flat »).
//
// Pourquoi : certaines règles de sécurité du projet doivent être vérifiées
// automatiquement, pas seulement relues (docs/rules/security.md) :
//   - dangerouslySetInnerHTML interdit (XSS : tout texte de l'API ou de l'IA
//     doit passer par JSX, qui l'échappe) ;
//   - eval / new Function / chaînes passées à setTimeout interdits ;
//   - liens target="_blank" sans rel="noreferrer" interdits.
// Les règles React recommandées attrapent en plus les erreurs courantes.

import react from 'eslint-plugin-react';

const browserGlobals = Object.fromEntries(
  ['window', 'document', 'navigator', 'location', 'console', 'fetch', 'setTimeout', 'clearTimeout',
    'AbortController', 'AbortSignal', 'URLSearchParams', 'URL', 'Intl', 'structuredClone',
    'requestAnimationFrame', 'cancelAnimationFrame', 'Response', 'DOMException', 'FormData', 'localStorage', 'sessionStorage', 'Node',
    'HTMLElement', 'Event', 'ErrorEvent', 'PromiseRejectionEvent']
    .map((name) => [name, 'readonly']),
);

export default [
  { ignores: ['dist/**', 'node_modules/**', 'playwright-report/**', 'test-results/**'] },
  {
    files: ['**/*.{js,jsx}'],
    ...react.configs.flat.recommended,
    languageOptions: {
      ...react.configs.flat.recommended.languageOptions,
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...browserGlobals, process: 'readonly' },
    },
    settings: { react: { version: 'detect' } },
    rules: {
      ...react.configs.flat.recommended.rules,
      // React 17+ : JSX ne demande plus d'importer React.
      ...react.configs.flat['jsx-runtime'].rules,
      // Apostrophe autorisée dans le texte JSX : elle est sans danger (JSX
      // échappe le texte) et omniprésente en français. Seuls « > » et « } »,
      // signes probables d'une faute de balisage, restent signalés.
      'react/no-unescaped-entities': ['error', { forbid: ['>', '}'] }],
      // Pas de PropTypes : projet en JavaScript simple, contrat d'API documenté.
      'react/prop-types': 'off',
      // --- Sécurité (non négociable) ---
      'react/no-danger': 'error',
      'react/no-danger-with-children': 'error',
      'react/jsx-no-target-blank': 'error',
      'react/jsx-no-script-url': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      // --- Qualité ---
      'no-undef': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      eqeqeq: ['error', 'always'],
    },
  },
  // Tests et configuration : exécutés par Node (process, vi, etc.).
  {
    files: ['tests/**/*.{js,jsx}', 'e2e/**/*.js', '*.config.js'],
    languageOptions: { globals: { process: 'readonly', Buffer: 'readonly', globalThis: 'readonly' } },
  },
];
