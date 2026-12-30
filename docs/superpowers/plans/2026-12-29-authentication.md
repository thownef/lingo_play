# Authentication Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Người dùng đăng ký, đăng nhập, giữ đăng nhập và đăng xuất được trên client; server biết chắc ai đang gọi mỗi API.

**Architecture:** Access token JWT 15 phút giữ trong bộ nhớ client. Refresh token ngẫu nhiên trong cookie HttpOnly, đổi mới mỗi lần dùng, gắn với một `Session` có bộ đếm lượt để phát hiện token bị trộm. Guard toàn cục chặn mọi route không đánh dấu `@Public()`.

**Tech Stack:** NestJS 12, Prisma 7, PostgreSQL 17, Zod 4, `@nestjs/jwt`, `@node-rs/argon2`, `@nestjs/throttler`, `@nestjs/swagger`; React 19, React Router 8, TanStack Query 5, React Hook Form.

**Spec:** [2026-12-29-authentication-design.md](../specs/2026-12-29-authentication-design.md). Khi kế hoạch và spec khác nhau, spec đúng.

## Global Constraints

- **Không commit** nếu chủ dự án chưa cho phép. Không đụng tới `.env` ngoài dòng `JWT_ACCESS_SECRET` ở Task 3. Không in giá trị trong `.env`.
- Giữ nguyên các giá trị đang để trống trong `.env.example`.
- Phiên bản ghim chính xác: `@nestjs/jwt` 12.0.6, `@node-rs/argon2` 2.2.2, `@nestjs/throttler` 6.8.0, `@nestjs/swagger` 12.2.0, `cookie-parser` 1.4.7, `react-hook-form` 7.94.0, `@hookform/resolvers` 7.1.0, `zod` 4.6.7 (cả client).
- TypeScript strict, không `any`. Server là CommonJS, `module: nodenext`.
- Mọi khóa chính `@default(uuid(7)) @db.Uuid`; mọi cột thời gian `@db.Timestamptz(3)`.
- Access token 15 phút; refresh token 30 ngày; phiên 90 ngày; khoảng chấp nhận 10 giây.
- Mật khẩu 12–128 ký tự, NFKC trước khi băm; Argon2id `m=19456, t=2, p=1`.
- Mật khẩu, token và hash không xuất hiện trong response, log hay thông báo lỗi.
- Lỗi luôn theo `ApiErrorBody` hiện có; client dựa vào `code`.
- E2e chỉ chạy trên database có tên kết thúc bằng `_test`.
- Chữ trên giao diện là tiếng Việt; code và comment là tiếng Anh.

## Review Focus

- Trình duyệt báo múi giờ bằng tên cũ (`Asia/Saigon`): đăng ký thành công (Task 3).
- Database hỏng lúc đăng nhập: 500 `INTERNAL_ERROR`, không phải `INVALID_CREDENTIALS` (Task 3); client giữ nguyên form và mời thử lại (Task 7).
- Cookie rác hoặc rất dài: 401, không phải 500 (Task 5).
- Body JSON hỏng: 400, không phải 500, không lặp lại nội dung (Task 2).
- Bấm gửi form hai lần: chỉ một request (Task 7).

## Cấu trúc file

```text
apps/server/
  prisma/schema.prisma, prisma/migrations/
  src/common/http/validation.pipe.ts        Zod issue → VALIDATION_ERROR
  src/users/users.{module,service,controller}.ts, user.dto.ts
  src/auth/auth.{module,controller,service}.ts, auth.schemas.ts
  src/auth/password.service.ts              NFKC + Argon2id
  src/auth/session.service.ts               phiên, refresh token, rotation
  src/auth/access-token.service.ts          ký và xác minh JWT
  src/auth/refresh-cookie.ts                đặt, đọc, xóa cookie
  src/auth/{access-token.guard,public.decorator,current-user.decorator}.ts
  src/docs/swagger.ts
  test/support/{test-database.js,test-app.ts}
  test/{database,http,auth,refresh,throttle}.e2e-spec.ts
apps/client/src/
  lib/api-client.ts                         fetch, lỗi, làm mới và gửi lại
  features/auth/session-store.ts            token và user trong bộ nhớ
  features/auth/{auth-provider,require-auth,guest-only}.tsx, return-to.ts
  features/auth/{login-page,register-page}.tsx, auth-schemas.ts, auth-errors.ts
  features/home/home-page.tsx
```

---

### Task 1: Database, migration và database test

**Files:**
- Modify: `apps/server/prisma/schema.prisma`, `apps/server/prisma.config.ts`, `apps/server/src/infrastructure/database/prisma.service.ts`, `apps/server/jest.e2e.config.js`, `apps/server/package.json`, `package.json`
- Create: `apps/server/prisma/migrations/`, `apps/server/test/support/test-database.js`
- Test: `apps/server/test/database.e2e-spec.ts`, `apps/server/test/health.e2e-spec.ts`

**Interfaces:**
- Produces: model `User`, `Session`, `RefreshToken` với đúng các trường trong mục "Dữ liệu" của spec; script `db:migrate` (`prisma migrate dev`) và `db:deploy` (`prisma migrate deploy`) ở cả hai `package.json`; `toTestDatabaseUrl(url: string): string` và `globalSetup` trong `test-database.js`.

- [ ] **Step 1: Cổng quyết định Prisma.** Viết schema, chạy `npm run db:migrate -- --name auth`. Kết quả: có migration, `lingo_play` có ba bảng. Nếu Prisma lỗi do Node 26: **dừng và hỏi chủ dự án**.
- [ ] **Step 2: Database test.** `toTestDatabaseUrl` thêm `_test` vào tên database, giữ nguyên nếu đã có (Jest có thể nạp config nhiều lần). `jest.e2e.config.js` ghi đè `process.env.DATABASE_URL` bằng kết quả đó, đặt `maxWorkers: 1`, và `globalSetup` chạy `prisma migrate deploy`; lệnh này tự tạo database nếu chưa có. `globalSetup` ném lỗi nếu tên không kết thúc bằng `_test`.
- [ ] **Step 3: Viết test trong `database.e2e-spec.ts`:**

```ts
it('runs on a _test database', ...)            // current_database() ends with _test
it('has no timestamp column without time zone', ...) // information_schema.columns → []
it('rejects two users with one email', ...)    // Prisma error code P2002
it('deletes sessions and tokens with their user', ...) // both counts are 0
it('finishes a running request before disconnecting on close', ...)
```

Test cuối: gọi một route test chạy `SELECT pg_sleep(0.5)` rồi `app.close()` ngay; request vẫn trả 200.

- [ ] **Step 4: Chạy** `npm run test:e2e`. Kết quả: test cuối FAIL.
- [ ] **Step 5: Sửa `PrismaService`:** đổi `onModuleDestroy` thành `onApplicationShutdown` (NestJS gọi sau khi đóng HTTP); pool `max: 10`; `transactionOptions: { maxWait: 2_000, timeout: 5_000 }`.
- [ ] **Step 6: Chạy lại** `npm run test:e2e`, gồm 11 test cũ. Kết quả: PASS. Kiểm tra `lingo_play` không có dòng nào do test ghi.

### Task 2: Nền HTTP

**Files:**
- Modify: `apps/server/src/{main,app.setup}.ts`, `src/config/env.ts`, `src/common/http/api-exception.filter.ts`, `apps/client/vite.config.ts`, `.env.example`, các test liên quan
- Create: `src/common/http/validation.pipe.ts`, `test/support/test-app.ts`
- Test: `src/config/env.spec.ts`, `src/common/http/api-exception.filter.spec.ts`, `test/http.e2e-spec.ts`

**Interfaces:**
- Produces: `configureApp(app: NestExpressApplication): void`; `createValidationPipe(): StandardSchemaValidationPipe`; `createTestApp(options?: { controllers?: Type[]; logger?: LoggerService }): Promise<NestExpressApplication>`; `Env` có thêm `HOST`.
- Mọi app phải được tạo với `bodyParser: false`; `configureApp` bật lại riêng `json`.

- [ ] **Step 1: Viết test:**

```ts
// env.spec.ts
it('requires NODE_ENV', ...)                   // throws /NODE_ENV/
it('listens on 127.0.0.1 by default', ...)     // HOST === '127.0.0.1'
// api-exception.filter.spec.ts
it('logs a deliberate 5xx HttpException', ...) // logger.error called once
it('does not log a 4xx', ...)
// http.e2e-spec.ts, using a test-only controller with a Zod body
it('serves health under /api only', ...)       // /api/health/live 200, /health/live 404
it('reports invalid input without echoing it', ...)
  // 400, code VALIDATION_ERROR, details [{ path: 'name', message: <string> }]
it('answers 400 to malformed JSON without echoing it', ...)
it('ignores urlencoded bodies', ...)           // 400 VALIDATION_ERROR
```

- [ ] **Step 2: Chạy** `npm test` và `npm run test:e2e`. Kết quả: các test mới FAIL.
- [ ] **Step 3: Triển khai.** `setGlobalPrefix('api')`, `useBodyParser('json')`, pipe toàn cục với `exceptionFactory` trả `{ code: 'VALIDATION_ERROR', message: 'Invalid request data', details }`. Schema gắn bằng `@Body({ schema })`. `main.ts` gọi `listen(PORT, HOST)`.
- [ ] **Step 4: Client.** Bỏ `rewrite` trong proxy, đổi target thành `http://127.0.0.1:<PORT>`.
- [ ] **Step 5: Chạy** lint, typecheck, test, e2e. Kết quả: PASS. `npm run dev`: trang trạng thái báo "API sẵn sàng"; `lsof` cho thấy API chỉ nghe ở `127.0.0.1`.

### Task 3: Đăng ký và đăng nhập

**Files:**
- Create: `src/users/{users.module,users.service,user.dto}.ts`, `src/auth/{auth.module,auth.controller,auth.service,auth.schemas,password.service,access-token.service,session.service,refresh-cookie}.ts`
- Modify: `src/app.module.ts`, `src/config/env.ts`, `src/app.setup.ts`, `.env.example`, `.env` (chỉ thêm một dòng)
- Test: `src/auth/{password.service,auth.schemas,access-token.service}.spec.ts`, `test/auth.e2e-spec.ts`

**Interfaces:**
- Consumes: `createTestApp`, `createValidationPipe`, `PrismaService`.
- Produces:

```ts
type UserDto = { id: string; email: string; displayName: string; timezone: string; createdAt: string };
type AuthResponse = { accessToken: string; user: UserDto };
type AuthUser = { userId: string; sessionId: string };

class PasswordService { hash(password: string): Promise<string>; verify(hash: string | null, password: string): Promise<boolean> }
class AccessTokenService { sign(user: AuthUser): Promise<string>; verify(token: string): Promise<AuthUser | null> }
type IssuedToken = { token: string; expiresAt: Date };
class SessionService { create(userId: string): Promise<{ sessionId: string; refresh: IssuedToken }> }
class UsersService {
  create(input: NewUser): Promise<User>;          // throws ConflictException EMAIL_TAKEN on P2002
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
}
setRefreshCookie(res, issued: IssuedToken, secure: boolean); readRefreshCookie(req): string | undefined; clearRefreshCookie(res, secure)
```

- [ ] **Step 1: Cổng quyết định Argon2.** Cài package, băm và kiểm tra một mật khẩu trên máy này, cả trong Jest. Nếu `@node-rs/argon2` không nạp được, dùng `argon2` 0.45.3 và ghi lại trong báo cáo.
- [ ] **Step 2: Viết unit test:**

```ts
// password.service.spec.ts
it('stores argon2id with the chosen cost', ...)   // /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/
it('accepts NFC and NFD forms of one password', ...)
it('returns false, after real work, when there is no hash', ...) // verify(null, …): argon2 verify was called
// auth.schemas.spec.ts
it('trims and lowercases the email', ...)
it.each(['Asia/Ho_Chi_Minh', 'Asia/Saigon', 'UTC'])('accepts timezone %s', ...)
it.each(['+07:00', 'Mars/Base', ''])('rejects timezone %s', ...)
it('limits the password to 12–128 characters', ...) // 11 ✗, 12 ✓, 128 ✓, 129 ✗
// access-token.service.spec.ts
it('round-trips the user and session', ...)
it.each(['expired', 'wrong secret', 'wrong issuer', 'alg none', 'garbage'])('rejects %s', ...) // null
```

- [ ] **Step 3: Viết `auth.e2e-spec.ts`:**

```ts
it('registers: 201, user without passwordHash, no-store, cookie', ...)
  // cookie: lingo_refresh, HttpOnly, SameSite=Strict, Path=/api/auth, no Secure in test
it('sets Secure in production', ...)
it('logs in with a differently cased email', ...)
it('gives the same 401 for a wrong password and an unknown email', ...) // INVALID_CREDENTIALS, equal bodies
it('gives 409 EMAIL_TAKEN for a duplicate', ...)
it('lets exactly one of two concurrent registrations win', ...) // [201, 409], one user row
it('stores neither the password nor the refresh token in plain text', ...)
it('writes neither to the log', ...)
it('answers 500, not 401, when the database is down', ...)
it('deletes only this user’s sessions that ended over 30 days ago on login', ...)
```

- [ ] **Step 4: Chạy** test. Kết quả: FAIL.
- [ ] **Step 5: Triển khai.** `verify(null, …)` so với một hash giả tạo sẵn cùng tham số. Schema đăng nhập chỉ yêu cầu mật khẩu từ 1 đến 128 ký tự, để không lộ quy tắc cũ khi quy tắc thay đổi. `JWT_ACCESS_SECRET` bắt buộc, ít nhất 32 ký tự. `.env.example` để trống biến này kèm lệnh tạo:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

- [ ] **Step 6: Thêm một dòng `JWT_ACCESS_SECRET`** ngẫu nhiên vào cuối `.env` nếu chưa có, không in giá trị ra.
- [ ] **Step 7: Chạy** lint, typecheck, test, e2e. Kết quả: PASS.

### Task 4: Guard, hồ sơ, giới hạn số lần thử và Swagger

**Files:**
- Create: `src/auth/{access-token.guard,public.decorator,current-user.decorator}.ts`, `src/users/users.controller.ts`, `src/docs/swagger.ts`
- Modify: `src/auth/{auth.module,auth.controller}.ts`, `src/health/health.controller.ts`, `src/users/users.module.ts`, `src/main.ts`, `test/support/test-app.ts`
- Test: `test/auth.e2e-spec.ts`, `test/throttle.e2e-spec.ts`

**Interfaces:**
- Consumes: `AccessTokenService.verify`, `UsersService.findById`.
- Produces: `@Public()`, `@CurrentUser(): AuthUser`, `GET /api/users/me`; `createTestApp` nhận thêm `throttling?: boolean`, mặc định `false` bằng `overrideGuard(ThrottlerGuard)`; `setupSwagger(app): void`.

- [ ] **Step 1: Viết test:**

```ts
it('blocks a route that is not marked public', ...)       // test-only controller → 401 UNAUTHORIZED
it('keeps health and auth routes public', ...)
it('returns the profile of the token owner only', ...)    // two users
it.each(['missing', 'malformed', 'expired', 'alg none'])('rejects a %s token', ...)
it('answers 401 when the user was deleted', ...)
// throttle.e2e-spec.ts
it('allows 10 logins a minute, then answers 429 TOO_MANY_REQUESTS', ...)
it('allows 5 registrations per 10 minutes', ...)
it('does not throttle other routes', ...)
```

- [ ] **Step 2: Chạy.** Kết quả: FAIL.
- [ ] **Step 3: Triển khai.** Guard đăng ký bằng `APP_GUARD`. `ThrottlerGuard` chỉ gắn trên `AuthController`, giới hạn đặt bằng `@Throttle` cho từng route.
- [ ] **Step 4: Swagger.** `/api/docs`, chỉ khi `NODE_ENV=development`, có bearer auth. Mô tả body bằng `z.toJSONSchema`. Nếu cách này không hợp với `@nestjs/swagger`, khai báo tay cho hai body và ghi lại trong báo cáo.
- [ ] **Step 5: Chạy** lint, typecheck, test, e2e. Kết quả: PASS. Với `NODE_ENV=production`, `/api/docs` trả 404.

### Task 5: Làm mới token và đăng xuất

**Files:**
- Modify: `src/auth/{session.service,auth.service,auth.controller}.ts`
- Test: `test/refresh.e2e-spec.ts`

**Interfaces:**
- Consumes: bảng `Session`, `RefreshToken`; các hàm trong `refresh-cookie.ts`.
- Produces:

```ts
type RotateResult = { ok: true; userId: string; sessionId: string; refresh: IssuedToken } | { ok: false };
SessionService.rotate(token: string): Promise<RotateResult>;
SessionService.revokeByToken(token: string): Promise<void>;
```

`rotate` trả kết quả thay vì ném lỗi trong transaction, để việc thu hồi được commit. `AuthService` đổi `{ ok: false }` thành 401 `INVALID_REFRESH_TOKEN` và xóa cookie.

- [ ] **Step 1: Viết test.** Điều khiển thời gian bằng cách lùi `rotatedAt` hoặc `expiresAt` trong database test, không chờ và không giả đồng hồ.

```ts
it('returns a new access token and a new cookie', ...)
it('lets two concurrent refreshes with one token both succeed', ...)      // session not revoked
it('accepts the previous token again within 10 seconds', ...)             // lost response
it('revokes the session when an old token returns after 10 seconds', ...) // newest token → 401 too
it('detects a thief who replayed inside the window', ...)
  // T1 → A2 and B2; use A2; shift 11 s; use B2 → 401 and the session is revoked
it('treats a token two generations old as stolen even within 10 seconds', ...)
it('refuses the token after logout, even within 10 seconds', ...)
it('does not survive a logout that races with a refresh', ...)            // any token issued → 401
it.each(['expired token', 'expired session', 'unknown', 'garbage', '10 kB'])('rejects %s with 401 and clears the cookie', ...)
it('never lets a refresh token outlive its session', ...)
it('logs reuse with user and session IDs but no token', ...)
it('does not log a warning for a refresh after logout', ...)
it('logs out with 204 with, without and with an invalid cookie', ...)
it('allows 60 refreshes a minute, then answers 429', ...)
```

- [ ] **Step 2: Chạy** `npm run test:e2e`. Kết quả: FAIL.
- [ ] **Step 3: Triển khai `rotate`** đúng năm bước trong mục "Làm mới token" của spec. Bước 2 là một `updateMany` có điều kiện `id`, `generation`, `revokedAt: null`; `count === 1` là thắng. Khi thua phải **đọc lại** phiên sau `updateMany`, vì bản đọc ở bước 1 đã cũ. Thời điểm hiện tại lấy sau khi đọc lại.
- [ ] **Step 4: Chạy** e2e năm lần liên tiếp để bắt lỗi do thứ tự chạy. Kết quả: PASS cả năm.
- [ ] **Step 5: Chạy** lint, typecheck, test. Kết quả: PASS.

### Task 6: Client giữ đăng nhập

**Files:**
- Create: `lib/api-client.ts`, `features/auth/{session-store.ts,auth-provider.tsx,require-auth.tsx,guest-only.tsx,return-to.ts}`, `features/home/home-page.tsx`
- Modify: `app/router.tsx`, `main.tsx`
- Test: `lib/api-client.test.ts`, `features/auth/{auth-provider.test.tsx,return-to.test.ts}`, `app/router.test.tsx`

**Interfaces:**
- Consumes: `AuthResponse`, `UserDto` và các `code` lỗi của server.
- Produces:

```ts
class ApiError extends Error { status: number; code: string; details?: { path: string; message: string }[] }
class NetworkError extends Error {}
apiFetch<T>(path: string, init?: RequestInit): Promise<T>;      // adds the bearer token, 10 s timeout
type Session = { accessToken: string; user: UserDto };
type AuthState = { status: 'loading' | 'unavailable' | 'anonymous' } | { status: 'authenticated'; session: Session };
refreshSession(): Promise<Session | null>;                      // null only for 401; shared by concurrent callers
useAuth(): { state: AuthState; login(input): Promise<void>; register(input): Promise<void>; logout(): Promise<void>; retry(): void };
safeReturnTo(value: unknown): string;                           // '/' unless an internal path
```

- [ ] **Step 1: Viết test:**

```ts
it('refreshes once for several 401 responses and resends each once', ...)
it('does not loop when the resent request is 401 again', ...)
it('does not refresh for INVALID_CREDENTIALS', ...)
it('drops the request and resets when the refresh returns another user', ...)
it.each([429, 500, 502, 'network error'])('stays signed in when refresh fails with %s', ...)
it('restores the session on load without showing the login page', ...)
it('refreshes once under StrictMode', ...)
it('shows retry, not login, when the first refresh cannot reach the API', ...)
it('lets a visitor open /register and /status', ...)
it('renders /status without waiting for auth', ...)
it('returns to the requested page after login', ...)
it('clears the query cache on login and logout', ...)
it('stays signed in when logout fails', ...)
it.each(['//evil.com', '/\\evil.com', 'https://evil.com', 'javascript:1', null])('safeReturnTo(%s) is /', ...)
it('never writes tokens to localStorage or sessionStorage', ...)
```

- [ ] **Step 2: Chạy** `npm test -w apps/client`. Kết quả: FAIL.
- [ ] **Step 3: Triển khai.** `RequireAuth` và `GuestOnly` bọc riêng nhóm route của mình; `/status` và trang 404 nằm ngoài. Đích quay lại truyền qua `location.state`, không qua URL. `HomePage` hiện tên, email và nút "Đăng xuất".
- [ ] **Step 4: Chạy** lint, typecheck, test, build. Kết quả: PASS.

### Task 7: Trang đăng nhập và đăng ký

**Files:**
- Create: `features/auth/{login-page.tsx,register-page.tsx,auth-schemas.ts,auth-errors.ts}`
- Modify: `app/router.tsx`, `apps/client/package.json` (thêm `@testing-library/user-event`)
- Test: `features/auth/{login-page,register-page}.test.tsx`

**Interfaces:**
- Consumes: `useAuth`, `ApiError`, `NetworkError`.
- Produces: `authErrorMessage(error: unknown): string`, tiếng Việt, dựa vào `code`.

- [ ] **Step 1: Viết test:**

```ts
it('shows field errors and sends nothing when the form is invalid', ...)
it('sends the browser timezone when registering', ...)
it('sends one request when submit is clicked twice', ...)
it.each(['INVALID_CREDENTIALS', 'EMAIL_TAKEN', 'TOO_MANY_REQUESTS', 'INTERNAL_ERROR', 'network'])('explains %s in Vietnamese and keeps the email', ...)
it('shows server VALIDATION_ERROR details on the right field', ...)
it('labels every field and sets autocomplete', ...) // email, current-password / new-password, name
it('moves focus to the first invalid field', ...)
```

- [ ] **Step 2: Chạy.** Kết quả: FAIL.
- [ ] **Step 3: Triển khai** bằng React Hook Form và `zodResolver`. Lỗi chung hiển thị trong vùng `role="alert"`. Hai trang có liên kết qua lại, giữ đích quay lại.
- [ ] **Step 4: Chạy** lint, typecheck, test, build. Kết quả: PASS.

### Task 8: Tài liệu và kiểm tra toàn bộ

**Files:**
- Modify: `README.md`, spec nếu có quyết định thay đổi

- [ ] **Step 1: README.** Thêm biến mới, lệnh tạo secret, `db:migrate` và `db:deploy`, database `_test`, Swagger, các địa chỉ `/api/...` mới, điều kiện trước khi deploy. Sửa phần Docker: `.env.example` không còn giá trị sẵn, nên phải điền `POSTGRES_*` và `DATABASE_URL`.
- [ ] **Step 2: Chạy** format:check, lint, typecheck, test, test:e2e, build. Kết quả: PASS hết.
- [ ] **Step 3: Migration từ đầu.** Tạo một database tạm có tên riêng, chạy `db:deploy`, kiểm tra ba bảng, rồi xóa đúng database đó. Không động tới database khác.
- [ ] **Step 4: Trình duyệt thật, `npm run dev`:** đăng ký; tải lại trang vẫn đăng nhập; đăng xuất; đăng nhập lại; mở và tải lại hai tab cùng lúc không bị đăng xuất; tắt API thì `/status` báo đúng và trang chính hiện nút thử lại. Cookie có đúng thuộc tính; `localStorage` trống.
- [ ] **Step 5: Dọn** tài khoản thử vừa tạo trong `lingo_play`, chỉ theo đúng email đã dùng để thử.
