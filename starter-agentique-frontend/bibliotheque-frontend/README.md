# Bibliothèque — Frontend

Interface web (React) de gestion des emprunts de livres d'une bibliothèque. Les clients y consultent le catalogue, leurs emprunts et demandent des recommandations d'emprunts proposées par une IA ; les bibliothécaires y gèrent le catalogue, les clients et les emprunts. Toutes les données passent par l'API du backend.

## Lancer le projet

<!-- À confirmer après validation de package.json (voir docs/rules/architecture.md). -->

```bash
npm ci
npm run dev
```

Prérequis : Node.js LTS (≥ 20) et le backend lancé localement.

## Configuration

Copier `.env.example` en `.env`, puis renseigner les valeurs. Le fichier `.env` n'est jamais versionné. Les variables `VITE_*` sont publiques : elles ne contiennent jamais de secret. La clé OpenAI n'existe que côté backend.

## Documentation du projet

| Fichier | Contenu |
|---|---|
| [PROJECT.md](PROJECT.md) | Objectif, fonctionnalités, critères d'acceptation |
| [AGENTS.md](AGENTS.md) | Instructions pour les agents de développement |
| [docs/STATUS.md](docs/STATUS.md) | État d'avancement et liste des tâches |
| [docs/HANDOFF.md](docs/HANDOFF.md) | Transmission de la dernière session de travail |
| [docs/api-contract.md](docs/api-contract.md) | Contrat d'API partagé avec le backend |
| [docs/rules/](docs/rules/) | Règles de sécurité, de développement et d'architecture |
| [docs/decisions/](docs/decisions/) | Décisions techniques (ADR) |

## Utiliser ce starter avec un agent

`AGENTS.md` est chargé automatiquement par plusieurs agents, dont GitHub Copilot dans VS Code, Cline et Kilo Code. Claude Code lit `CLAUDE.md`, qui importe `AGENTS.md` avec la ligne `@AGENTS.md`.

Le comportement exact (fichiers chargés, ordre de priorité, sous-dossiers) dépend de l'outil et de sa version : vérifiez-le dans sa documentation.
