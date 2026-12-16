# ADR-003 — En-têtes de sécurité et Content Security Policy

Date : 2026-12-11 · Statut : proposé, à valider

## Contexte

A02 et A05 demandent des en-têtes de sécurité et une CSP côté frontend pour limiter l'impact d'une éventuelle XSS et le clickjacking.

## Décision

En production, le serveur qui sert les fichiers statiques (reverse proxy ou hébergeur) envoie :

```text
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:;
                         connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self';
                         form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

Aucun script ni feuille de style tiers ; s'il en faut un, SRI obligatoire et CSP mise à jour par ADR.

## Alternatives écartées

- Balise `<meta http-equiv="Content-Security-Policy">` seule : ne couvre pas `frame-ancestors` ; acceptable seulement en complément.
- CSP avec `unsafe-inline` : annule l'essentiel de la protection.

## Conséquences

- Pas de styles ou scripts en ligne dans `index.html` ; vérifier que le build Vite n'en génère pas.
- Le choix de l'hébergement (et donc de l'endroit où configurer ces en-têtes) reste à décider.
- Vérifié au jalon 7 (2026-12-16) : `vite preview` sert le build avec cette CSP (sans `upgrade-insecure-requests` ni HSTS, la prévisualisation étant en HTTP) ; les tests Playwright (`e2e/`) parcourent l'application dans Edge sans aucune violation, et un script injecté dans la page est bien bloqué. Le build ne contient ni script ni style en ligne, ni carte de source.
