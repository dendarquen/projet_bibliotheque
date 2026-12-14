# Bibliothèque — Backend (API)

API Node.js de gestion des emprunts de livres d'une bibliothèque. Elle sert d'intermédiaire entre le frontend React, la base de données et OpenAI, qu'elle utilise pour proposer aux clients des recommandations d'emprunts à partir de leurs emprunts précédents et des catégories de livres empruntés.

## Lancer le projet

<!-- À confirmer après validation de package.json (voir docs/rules/architecture.md). -->

```bash
npm ci
npm run dev
```

Prérequis : Node.js LTS (≥ 20), PostgreSQL (≥ 15).

## Configuration

Copier `.env.example` en `.env`, puis renseigner les valeurs. Le fichier `.env` n'est jamais versionné ni affiché. La clé OpenAI reste exclusivement côté serveur : elle n'apparaît jamais dans le frontend, le dépôt, les journaux ou les réponses HTTP.

## Documentation du projet

| Fichier | Contenu |
|---|---|
| [PROJECT.md](PROJECT.md) | Objectif, fonctionnalités, critères d'acceptation |
| [AGENTS.md](AGENTS.md) | Instructions pour les agents de développement |
| [docs/STATUS.md](docs/STATUS.md) | État d'avancement et liste des tâches |
| [docs/HANDOFF.md](docs/HANDOFF.md) | Transmission de la dernière session de travail |
| [docs/api-contract.md](docs/api-contract.md) | Contrat d'API partagé avec le frontend |
| [docs/data-model.md](docs/data-model.md) | MLD fourni, table Suggestions et relation Associer vers les livres, MLD complété (comptes) |
| [docs/threat-model.md](docs/threat-model.md) | Menaces et cas d'abus (OWASP) |
| [docs/rules/](docs/rules/) | Règles de sécurité, de développement et d'architecture |
| [docs/decisions/](docs/decisions/) | Décisions techniques (ADR) |

## Utiliser ce starter avec un agent

`AGENTS.md` est chargé automatiquement par plusieurs agents, dont GitHub Copilot dans VS Code, Cline et Kilo Code. Claude Code lit `CLAUDE.md`, qui importe `AGENTS.md` avec la ligne `@AGENTS.md`.

Le comportement exact (fichiers chargés, ordre de priorité, sous-dossiers) dépend de l'outil et de sa version : vérifiez-le dans sa documentation.
