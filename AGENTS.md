# Feishin

Personal fork. Changes are not meant for upstream.

- Use a plain dash "-", never an em dash.
- `.scratch/` is gitignored. Feature specs (`.scratch/<feature>/spec.md`) and throwaway scripts go there.
- Run ad-hoc Node scripts from the repo root with `pnpm exec`. pnpm's strict `node_modules` layout breaks module resolution from a temp directory.

## Docs

Read the one that covers what you are changing:

- `docs/agents/architecture.md`: work across main / preload / renderer / remote / web, `window.api`, import boundaries
- `docs/agents/api.md`: fetches, mutations, query keys, normalize, the local copy of the library
- `docs/agents/frontend.md`: UI, styles, theme, i18n, client state
- `docs/agents/logging.md`: failures, fallbacks, engine and connection lifecycle

## Commits

CI does not run on this fork, so check locally. Before a commit, run `pnpm run typecheck` if TypeScript changed, stage the changes and run `pnpm lint:staged`, which fixes what it can.

Messages are Conventional Commits, and only the scopes in `commitlint.config.mjs` are allowed. `docs/agents/commits.md` says which scope to use for what.

## Packaging and installing

- `pnpm run package:dev` builds an unpacked app in `dist/win-unpacked`. If T3 Code holds `app.asar` open there, packaging fails with EBUSY after it has deleted the rest of the folder. Package to another folder instead: `pnpm run build`, then `pnpm exec electron-builder --dir "-c.directories.output=dist/development"`.
- The installed app runs from `C:\Program Files\Feishin\resources\app.asar`. Only replace it when asked to install or deploy.
