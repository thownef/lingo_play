# Server Agent Instructions

NestJS 12 REST API with Prisma 7, PostgreSQL 17, Zod and Jest. The rules in the [root AGENTS.md](../../AGENTS.md) also apply.

## Commands

Run from the repository root.

- Run one unit test file: `npm test -w apps/server -- src/modules/auth/auth.service.spec.ts`
- Run one e2e file: `npm run test:e2e -w apps/server -- test/auth.e2e-spec.ts`
- Regenerate the Prisma client: `npm run db:generate -w apps/server`
- Create a migration (the user runs this): `npm run db:migrate -- --name add_videos`

## Architecture

- This is a modular monolith. Each feature is a module in `src/modules/<name>/`.
- Keep `<name>.module.ts`, `<name>.controller.ts`, `<name>.service.ts` and `<name>.schemas.ts` at the top of the module. Put supporting files in `guards/`, `services/` or `utils/`. Small modules stay flat.
- `src/common/` holds what several modules import. It must not import from `src/modules/`.
- Other modules must not import from `auth`; use `@Public()` and `@CurrentUser()` from `src/common/decorators/`.
- `src/infrastructure/` holds technical connections such as the database. Put external services such as YouTube behind a clear interface in `src/integrations/`.
- Controllers handle HTTP only. Business logic and Prisma queries belong in services.
- Do not add Repository, UseCase or Interface layers by default.

## Requests And Responses

- Validate input with a Zod schema: `@Body({ schema: registerSchema }) input: RegisterInput`. Infer the type with `z.infer`; do not write a separate DTO class.
- Return an explicit DTO, as `toUserDto` does. Never return a Prisma model, or new columns leak.
- JSON fields are `camelCase`, and dates are ISO 8601 with `Z`.
- Throw Nest exceptions. Give a `code` in `UPPER_SNAKE_CASE` when the client must tell the error apart: `new ConflictException({ code: 'EMAIL_TAKEN', message: '...' })`. `ApiExceptionFilter` builds the response with only `code`, `message` and optional `details`; do not hand-roll error bodies.
- The API accepts JSON only. Do not enable `urlencoded`: a form on another site could send it with our cookies.

## Authorization

- Every route requires sign-in. Mark public routes with `@Public()` on the method, never on the class.
- Take the user from `@CurrentUser()`. Never trust a user ID sent by the client.
- Include the owner's ID in every query on private data, and test that another user cannot reach it.
- Rate-limit sensitive public routes with `@Throttle()`.
- Check the type and size of uploaded files.
- Store only hashes of passwords (Argon2id) and refresh tokens.

## Database

- Tables and columns are `snake_case`: `@@map("table_names")` on every model, `@map("column_name")` on every multi-word field.
- Primary keys: `@id @default(uuid(7)) @db.Uuid`.
- Timestamps are always UTC: `DateTime @db.Timestamptz(3)`.
- Define foreign keys with an explicit `onDelete`, unique constraints, and indexes based on real queries.
- Use transactions for writes that must succeed together, and avoid N+1 queries.
- Rely on unique constraints rather than checking first, because two requests can race.
- Change the schema through Prisma migrations and commit them. Do not edit a migration that has been committed.
- Never migrate, reset or change the development database; the user runs those commands. Tests use only the `_test` database.

## Tests

- Unit tests sit next to the source as `*.spec.ts` and need no database.
- E2e tests live in `test/*.e2e-spec.ts` and use real PostgreSQL. Do not mock the database there.
- Test success, failure and ownership. Keep tests deterministic; do not depend on real time or test order.
