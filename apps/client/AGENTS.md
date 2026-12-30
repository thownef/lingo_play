# Client Agent Instructions

React 19 app with Vite, TypeScript, Tailwind CSS 4, React Router, TanStack Query, React Hook Form, Zod, Axios and Vitest. The rules in the [root AGENTS.md](../../AGENTS.md) also apply.

## Commands

Run from the repository root.

- Run one test file: `npm test -w apps/client -- src/routes/index.test.tsx`
- Build: `npm run build -w apps/client`

## Structure

- Feature code lives in `src/modules/<name>/`, split when needed into `pages/<page>/index.tsx`, `components/`, `hooks/`, `services/`, `core/` and `utils/`.
- Form schemas live in `core/config/form/`, enums in `core/enum/`.
- Code used by several modules lives in `src/shared/`, which must not import from `src/modules/`. Reuse it before creating duplicates.
- Routes are assembled in `src/routes/index.tsx` from the files in `src/routes/modules/`. Put pages that need sign-in under `PrivateRoute`, and sign-in pages under `GuestRoute`.
- Axios is configured in `src/plugins/axios/`.

## Naming And Imports

- Use the `@/` alias for imports from another folder in `src`.
- Component files are `PascalCase`, except `index.tsx`. Most other files are kebab-case.
- Services are `*.service.ts` and enums `*.enum.ts`.
- Hooks start with `use`. Name local event handlers `handle<Action>` and function props `on<Action>`.
- Prefix new boolean variables and state with `is`.

## Data And API

- Call the API through `ApiService`. Components never call Axios or `fetch` directly.
- Endpoint functions live in the module's `services/<name>.service.ts`, with the link in a constant: `const BASE_URL = 'videos'`. Leave out `/api` and the leading `/`, because Axios adds `/api`.
- `ApiService` returns the response body, not the Axios response.
- Use `useQuery` and `useMutation` for server data, and pass `signal` to queries. Do not copy server data into another store.
- Errors are `ApiError` (with `code`) or `NetworkError`. Decide by `code`, never by `message`. Do not swallow errors by returning `null`.
- Do not pass an `AxiosError` on or log it: it contains the password and token that were sent.
- For uploads, send `FormData` and do not set `Content-Type`.

## Enums

- Use the enums in `src/shared/core/enum` for page paths, statuses and error codes, such as `PagePath.LOGIN`. An enum used by one module stays in that module.
- Do not create an enum for API links.
- Add an error code to `ApiErrorCode` when the client must handle it; it does not sync with the server.

## Sign-In

- Read the user with `useAuth()`.
- Keep the access token in memory only. Never put tokens or user data in `localStorage` or `sessionStorage`.
- `ApiService` already refreshes the token and resends the request. Do not repeat that logic elsewhere.

## Components, Forms And Styling

- Build forms with React Hook Form and Zod through `zodResolver`. Reuse `FormInput` and `SubmitButton`.
- Keep validation limits the same as in the server's `*.schemas.ts`.
- Style with Tailwind utility classes. Do not add a UI library without approval.
- Show loading and error states, and keep the UI usable by keyboard and screen readers.
- Render user content, including subtitles, as plain text. Do not use `dangerouslySetInnerHTML`.
- Prefer early returns to nested `if` statements, and `switch` for matching several values.

## Tests

- Tests sit next to the source as `*.test.ts` or `*.test.tsx`.
- Test what the user sees with Testing Library. Use `openApp()` to test whole pages and the fake API in `src/test/fake-api.ts` for responses.
- Write literal paths such as `/login` in tests, so that a wrong enum value is caught.
