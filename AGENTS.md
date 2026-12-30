# Agent Instructions

Lingo Play is a platform for learning English through YouTube videos. This repository is an npm workspaces monorepo on Node 26 and TypeScript, with two apps:

- `apps/server`: NestJS API. Read [apps/server/AGENTS.md](apps/server/AGENTS.md) before changing it.
- `apps/client`: React app. Read [apps/client/AGENTS.md](apps/client/AGENTS.md) before changing it.

[README.md](README.md) covers setup, scripts, environment variables and known limitations. Designs and plans live in `docs/superpowers/`; plans are historical records, so follow the current code when a path differs.

## Communication

- Always respond to the user in Vietnamese.
- This is also a learning project: explain the reason and the trade-offs of important decisions, and challenge a suggestion when there is a technical reason.
- Write code, identifiers, comments, commit messages and API messages in English. Write UI text and the README in Vietnamese.

## Workflow

- Work milestone by milestone. Propose a design and wait for approval before a new feature, dependency or architectural change.
- Inspect similar existing code before coding and follow its conventions.
- Prefer simple solutions; do not add layers or abstractions without a clear need.
- Make the smallest reasonable change and avoid unrelated refactoring.
- Do not overwrite changes made by the user.
- Cover behavior changes and bug fixes with automated tests, including failure cases.
- Run the relevant checks before finishing. Never claim a check passed unless it ran successfully, and report any check that could not run.
- Review the final git diff before finishing.
- Update the README when setup, scripts, structure or conventions change.

## Commands

Run from the repository root.

- Install dependencies: `npm ci`
- Run both apps: `npm run dev`
- Lint: `npm run lint`
- Type-check: `npm run typecheck`
- Unit tests: `npm test`
- API e2e tests: `npm run test:e2e` (needs PostgreSQL)
- Build: `npm run build`
- Check formatting: `npm run format:check`
- Format only the files you touched: `npx prettier --write path/to/file`

The user often has `npm run dev` running. Do not stop processes you did not start.

## Code Style

- Use strict TypeScript. Avoid `any` unless there is a justified reason.
- Comments are few and short. Explain a non-obvious why, such as security, race conditions or surprising library behavior; never restate the code.
- Create a subfolder only when there is a file to put in it.
- Pin exact dependency versions, and check compatibility before adding or upgrading one. Do not run `npm audit fix --force`.

## Security

- Never commit, print or log secrets, passwords, tokens or the values in `.env`.
- Add new environment variables to `.env.example` without real values.
- Do not edit generated or dependency directories: `node_modules/`, `dist/`, `apps/server/src/generated/`.
- Do not scrape or extract YouTube subtitles without authorization, and do not download or redistribute video content.

## Git

- Do not commit or push without the user's explicit permission.
- Keep commits small and logically grouped.
- Commit message format: `<type>: <one short English sentence describing the task>`. Use `fix`, `feat`, `refactor`, `test`, `docs` or `chore` as the type.
- Example: `feat: add YouTube video to personal library`.
