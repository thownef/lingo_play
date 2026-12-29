# Project Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dựng repo Lingo Play với API NestJS, web React và PostgreSQL, chạy và test được từ bản cài sạch.

**Architecture:** Monorepo npm workspaces gồm `apps/server` (modular monolith, CommonJS) và `apps/client`. API nối PostgreSQL qua Prisma driver adapter. Web gọi API qua proxy của Vite.

**Tech Stack:** Node 26, TypeScript 6, NestJS 12, Prisma 7, PostgreSQL 17, Zod 4, Jest 30, React 19, Vite 8, Vitest 5, Tailwind 4.

**Spec:** `docs/superpowers/specs/2026-12-29-project-foundation-design.md`

## Global Constraints

- Node `>=26.15.1 <27`; TypeScript đúng `6.0.3`; Prisma, client và adapter đúng `7.10.1`. Các phiên bản khác theo bảng trong spec.
- Cài bằng `--save-exact`. Không dùng `--force` hay `--legacy-peer-deps`.
- TypeScript `strict`; không dùng `any`.
- **Không commit nếu người dùng chưa cho phép.** Cuối mỗi task chỉ chạy `git status --short` và báo cáo.
- Không commit `.env` hoặc client Prisma được sinh ra.
- Mốc thời gian luôn là UTC: cột `@db.Timestamptz(3)`, session database `UTC`, API trả ISO 8601 có `Z`.
- Không tạo module nghiệp vụ, model Prisma, Redis, Swagger.
- API ở cổng 3001, web ở 5173, PostgreSQL ở `127.0.0.1:5432`.

## Review Focus

1. Database mất kết nối khi API đang chạy: tiến trình không sập, readiness trả 503 rồi tự phục hồi (Task 3).
2. Database nhận kết nối nhưng không trả lời: readiness trả 503 trong khoảng 2 giây (Task 3).
3. `.env` thiếu hoặc sai: API dừng, nêu tên biến và không lộ mật khẩu (Task 1).
4. Lỗi bất ngờ chứa thông tin nhạy cảm: response chỉ có thông báo chung (Task 2).
5. API chưa chạy khi mở web: hiện "Không kết nối được API", không tải mãi (Task 4).

## File Structure

```text
package.json, tsconfig.base.json, eslint.config.mjs, .prettierrc.json, .prettierignore
.nvmrc, .gitignore, .env.example, docker-compose.yml, README.md
apps/server/
  package.json, nest-cli.json, tsconfig.json, tsconfig.build.json
  jest.config.js, jest.e2e.config.js, prisma.config.ts
  prisma/schema.prisma
  src/main.ts                       khởi động tiến trình
  src/app.module.ts                 ghép module
  src/app.setup.ts                  thiết lập chung cho main và e2e
  src/config/env.ts                 schema và kiểm tra biến môi trường
  src/common/http/api-exception.filter.ts
  src/infrastructure/database/{database.module,prisma.service}.ts
  src/health/{health.module,health.controller,health.service}.ts
  test/health.e2e-spec.ts, test/support/tcp-proxy.ts
apps/client/
  package.json, index.html, vite.config.ts, tsconfig.json
  src/main.tsx, src/app/router.tsx, src/index.css, src/test/setup.ts
  src/features/status/{status-api.ts,status-page.tsx}
```

Unit test đặt cạnh file nguồn: `*.spec.ts` cho API, `*.test.tsx` cho web.

---

### Task 1: Workspace, NestJS và kiểm tra cấu hình

**Files:**
- Create: các file ở thư mục gốc, trừ `docker-compose.yml` và `README.md`
- Create: `apps/server/{package.json,nest-cli.json,tsconfig.json,tsconfig.build.json,jest.config.js}`, `src/main.ts`, `src/app.module.ts`, `src/config/env.ts`
- Test: `apps/server/src/config/env.spec.ts`, `apps/server/src/app.module.spec.ts`

**Interfaces:**
- Produces: `type Env = { NODE_ENV: 'development' | 'test' | 'production'; PORT: number; DATABASE_URL: string }`
- Produces: `validateEnv(raw: Record<string, unknown>): Env`
- Produces: `AppModule`; `ConfigService<Env, true>` dùng được toàn cục

- [ ] **Step 1: Kiểm tra môi trường.** Chạy `node -v`. Expected: `v26.15.1` hoặc bản 26 mới hơn. Nếu khác thì dừng.
- [ ] **Step 2: Tạo workspace gốc.** Chạy `git init -b main`. `package.json`: `private: true`, `workspaces: ["apps/*"]`, `engines.node: ">=26.15.1 <27"`. `.nvmrc`: `26`. Script gốc:

| Script | Việc làm |
|---|---|
| `dev:server`, `dev:client` | Gọi `dev` của workspace tương ứng |
| `lint` | `eslint .` |
| `format`, `format:check` | Prettier ghi hoặc kiểm tra |
| `typecheck`, `test`, `build` | Chạy ở mọi workspace với `--workspaces --if-present` |
| `test:e2e` | Chạy ở `apps/server` |
| `db:up`, `db:down` | `docker compose up -d --wait`, `docker compose down` |

- [ ] **Step 3: Cấu hình công cụ.** `tsconfig.base.json` bật `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`. ESLint flat config dùng `recommendedTypeChecked` của typescript-eslint và `eslint-config-prettier`. `.gitignore` gồm `node_modules`, `dist`, `coverage`, `.env`, `apps/server/src/generated`.
- [ ] **Step 4: Tạo `apps/server`.** Không đặt `"type": "module"`. `tsconfig.json` dùng `module: nodenext`, `experimentalDecorators`, `emitDecoratorMetadata`. Jest dùng `ts-jest`, `testEnvironment: node`, pattern `src/**/*.spec.ts`.
- [ ] **Step 5: Viết test nạp NestJS.** `app.module.spec.ts` đặt `process.env.DATABASE_URL`, tạo module bằng `Test.createTestingModule({ imports: [AppModule] })` và kiểm tra `compile()` thành công.
- [ ] **Step 6: Cổng quyết định Jest.** Tạo `AppModule` rỗng, chạy `npm test -w apps/server`. Expected: PASS. Nếu Jest không nạp được ESM của NestJS, thử `NODE_OPTIONS=--experimental-vm-modules`. Vẫn hỏng thì dừng và hỏi người dùng.
- [ ] **Step 7: Viết test cấu hình (chưa có code).**

```ts
const url = 'postgresql://u:secret@localhost:5432/db';

it('applies defaults and coerces PORT', () => {
  expect(validateEnv({ DATABASE_URL: url })).toEqual({
    NODE_ENV: 'development', PORT: 3001, DATABASE_URL: url,
  });
  expect(validateEnv({ DATABASE_URL: url, PORT: '4000' }).PORT).toBe(4000);
});
it('names a missing DATABASE_URL', () => {
  expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
});
it.each(['0', '65536', 'abc'])('rejects PORT=%s', (PORT) => {
  expect(() => validateEnv({ DATABASE_URL: url, PORT })).toThrow(/PORT/);
});
it('rejects a non-PostgreSQL URL without leaking it', () => {
  const run = () => validateEnv({ DATABASE_URL: 'mysql://u:secret@localhost/db' });
  expect(run).toThrow(/DATABASE_URL/);
  expect(run).not.toThrow(/secret/);
});
```

- [ ] **Step 8: Chạy test.** Expected: FAIL vì chưa có `validateEnv`.
- [ ] **Step 9: Viết `validateEnv` bằng Zod** và nối vào `ConfigModule.forRoot({ isGlobal: true, envFilePath: '../../.env', validate: validateEnv })`. `main.ts` lắng nghe `PORT` lấy từ `ConfigService`. `.env.example` chứa `NODE_ENV`, `PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` và `DATABASE_URL` khớp với chúng, dùng giá trị chỉ dành cho máy cục bộ.
- [ ] **Step 10: Kiểm tra.** `npm run lint && npm run typecheck && npm test && npm run build`. Expected: tất cả qua. Báo cáo `git status --short`.

---

### Task 2: Định dạng lỗi chung

**Files:**
- Create: `apps/server/src/common/http/api-exception.filter.ts`, `apps/server/src/app.setup.ts`
- Modify: `apps/server/src/main.ts`
- Test: `apps/server/src/common/http/api-exception.filter.spec.ts`

**Interfaces:**
- Consumes: `AppModule`
- Produces: `type ApiErrorBody = { statusCode: number; code: string; message: string; details?: unknown; path: string; timestamp: string }`
- Produces: `class ApiExceptionFilter implements ExceptionFilter`
- Produces: `configureApp(app: INestApplication): void`, gắn filter và gọi `enableShutdownHooks()`

Quy tắc: `HttpException` có body chứa `code` thì giữ `code`, `message`, `details`. Nếu không có `code`, lấy tên trong `HttpStatus` (ví dụ `NOT_FOUND`). `path` không gồm query string, vì query có thể chứa token.

- [ ] **Step 1: Viết test** với một controller chỉ có trong test, gọi qua Supertest:

```ts
it('formats unknown routes', async () => {
  const res = await request(app.getHttpServer()).get('/missing?token=abc').expect(404);
  expect(res.body).toMatchObject({ statusCode: 404, code: 'NOT_FOUND', path: '/missing' });
  expect(new Date(res.body.timestamp).toISOString()).toBe(res.body.timestamp);
});
it('keeps an explicit code and details', async () => {
  // route ném new BadRequestException({ code: 'INVALID_INPUT', message: 'Invalid', details: ['x'] })
  const res = await request(app.getHttpServer()).get('/explicit').expect(400);
  expect(res.body).toMatchObject({ code: 'INVALID_INPUT', message: 'Invalid', details: ['x'] });
});
it('hides unexpected errors', async () => {
  // route ném new Error('password=secret')
  const res = await request(app.getHttpServer()).get('/boom').expect(500);
  expect(res.body).toMatchObject({ code: 'INTERNAL_ERROR', message: 'Internal server error' });
  expect(res.text).not.toContain('secret');
});
```

- [ ] **Step 2: Chạy test.** Expected: FAIL.
- [ ] **Step 3: Viết filter và `configureApp`**, gọi `configureApp` trong `main.ts`. Lỗi không phải `HttpException` được ghi kèm stack bằng `Logger` của NestJS.
- [ ] **Step 4: Kiểm tra** như Task 1, Step 10.

---

### Task 3: PostgreSQL, Prisma và health check

**Files:**
- Create: `docker-compose.yml`, `apps/server/prisma/schema.prisma`, `apps/server/prisma.config.ts`, `apps/server/jest.e2e.config.js`
- Create: `src/infrastructure/database/*`, `src/health/*` theo cấu trúc trên
- Modify: `apps/server/src/app.module.ts`, `apps/server/package.json`
- Test: `apps/server/src/health/health.service.spec.ts`, `apps/server/test/health.e2e-spec.ts`, `apps/server/test/support/tcp-proxy.ts`

**Interfaces:**
- Consumes: `Env`, `configureApp`, `ApiExceptionFilter`
- Produces: `class PrismaService extends PrismaClient`, export từ `DatabaseModule`
- Produces: `HealthService.isDatabaseReachable(timeoutMs = 2000): Promise<boolean>`
- Produces: `GET /health/live`, `GET /health/ready` theo bảng trong spec
- Produces (test): `startTcpProxy(target: { host: string; port: number }): Promise<{ port: number; setMode(mode: 'forward' | 'refuse' | 'hang'): void; close(): Promise<void> }>`

- [ ] **Step 1: Compose.** Image `postgres:17-alpine`, cổng `127.0.0.1:5432:5432`, biến lấy từ `.env`, healthcheck `pg_isready`, named volume. Chạy `cp .env.example .env` (chỉ khi chưa có `.env`), rồi `npm run db:up`. Expected: container `healthy`.
- [ ] **Step 2: Cổng quyết định Prisma.** Generator `prisma-client`, `moduleFormat = "cjs"`, output `../src/generated/prisma`; datasource `postgresql`, không có model. `prisma.config.ts` nạp `../../.env` và dùng `process.env.DATABASE_URL ?? ''`, để `generate` chạy được khi chưa có `.env`. Thêm script `db:generate` và gọi nó trước `dev`, `typecheck`, `test`, `test:e2e`, `build`. Chạy `npm run db:generate -w apps/server`. Expected: có `PrismaClient`. Nếu không, dừng và hỏi người dùng.
- [ ] **Step 3: Viết unit test cho `HealthService`** với `PrismaService` giả chỉ có `$queryRaw`:

```ts
it('is true when the query succeeds', async () => {
  queryRaw.mockResolvedValue([{ '?column?': 1 }]);
  await expect(service.isDatabaseReachable()).resolves.toBe(true);
});
it('is false when the query fails', async () => {
  queryRaw.mockRejectedValue(new Error('down'));
  await expect(service.isDatabaseReachable()).resolves.toBe(false);
});
it('is false when the query hangs', async () => {
  queryRaw.mockReturnValue(new Promise(() => undefined));
  await expect(service.isDatabaseReachable(20)).resolves.toBe(false);
});
```

- [ ] **Step 4: Viết e2e test** với PostgreSQL thật. Test đi qua `startTcpProxy`; `DATABASE_URL` trỏ tới cổng của proxy.

```ts
it('reports live and ready', async () => {
  await http().get('/health/live').expect(200, { status: 'ok' });
  await http().get('/health/ready').expect(200, { status: 'ok', checks: { database: 'up' } });
});
it('survives a dropped database and recovers', async () => {
  await http().get('/health/ready').expect(200);
  proxy.setMode('refuse'); // cũng ngắt các kết nối đang mở
  const res = await http().get('/health/ready').expect(503);
  expect(res.body).toMatchObject({
    code: 'DATABASE_UNAVAILABLE', message: 'Database is unavailable', path: '/health/ready',
  });
  await http().get('/health/live').expect(200);
  proxy.setMode('forward');
  await http().get('/health/ready').expect(200);
});
it('times out when the database hangs', async () => {
  proxy.setMode('hang'); // ngắt kết nối cũ, nhận kết nối mới nhưng không trả lời
  const startedAt = Date.now();
  await http().get('/health/ready').expect(503);
  expect(Date.now() - startedAt).toBeLessThan(3000);
});
```

Thêm test múi giờ. Role của database test được đặt múi giờ khác, để test không qua nhờ mặc định UTC của container:

```ts
it('uses UTC even when the role defaults to another timezone', async () => {
  // trước khi tạo app: ALTER ROLE CURRENT_USER SET timezone = 'Asia/Ho_Chi_Minh'
  // trong finally: ALTER ROLE CURRENT_USER RESET timezone
  const rows = await prisma.$queryRaw<{ tz: string }[]>`SELECT current_setting('TimeZone') AS tz`;
  expect(rows).toEqual([{ tz: 'UTC' }]);
});
```

Thêm một test khởi động app khi proxy ở chế độ `refuse`: `/health/live` trả 200, `/health/ready` trả 503.

- [ ] **Step 5: Chạy cả hai bộ test.** Expected: FAIL vì chưa có module.
- [ ] **Step 6: Viết `PrismaService`** bằng `PrismaPg` với `connectionTimeoutMillis: 2000` và `options: '-c timezone=UTC'`. Không gọi `$connect()` khi khởi động; gọi `$disconnect()` trong `onModuleDestroy`.
- [ ] **Step 7: Viết `HealthService`, `HealthController`, `HealthModule`.** Dùng `SELECT 1` và luôn xóa timer. Khi không kết nối được, controller ném `ServiceUnavailableException` với `code` và `message` như test.
- [ ] **Step 8: Kiểm tra.** Các lệnh của Task 1, Step 10, cùng `npm run test:e2e`. Expected: tất cả qua, Jest tự thoát mà không cần `--forceExit`.

---

### Task 4: Web React

**Files:**
- Create: toàn bộ `apps/client` theo cấu trúc trên
- Modify: `eslint.config.mjs` (thêm `eslint-plugin-react-hooks` cho `apps/client`)
- Test: `apps/client/src/features/status/status-page.test.tsx`

**Interfaces:**
- Consumes: `GET /health/ready`
- Produces: `type ApiStatus = 'ready' | 'database-down'`
- Produces: `fetchApiStatus(signal?: AbortSignal): Promise<ApiStatus>`: gọi `/api/health/ready`; 200 là `ready`, 503 là `database-down`, còn lại ném lỗi
- Produces: `StatusPage`

- [ ] **Step 1: Tạo ứng dụng** với React, Vite, Tailwind qua `@tailwindcss/vite`, Vitest `jsdom` và Testing Library. Proxy `/api` tới `http://localhost:3001`, bỏ tiền tố `/api`; `strictPort: true`.
- [ ] **Step 2: Viết test** với `fetch` giả và `QueryClient` mới cho mỗi test:

```tsx
it.each([
  [200, 'API sẵn sàng'],
  [503, 'Database không khả dụng'],
  [500, 'Không kết nối được API'],
])('shows the state for HTTP %i', async (status, text) => {
  fetchMock.mockResolvedValue(new Response('{}', { status }));
  renderPage();
  expect(screen.getByText('Đang kiểm tra…')).toBeInTheDocument();
  expect(await screen.findByText(text)).toBeInTheDocument();
});
it('shows an error when the network fails', async () => {
  fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
  renderPage();
  expect(await screen.findByText('Không kết nối được API')).toBeInTheDocument();
});
```

- [ ] **Step 3: Chạy test.** Expected: FAIL.
- [ ] **Step 4: Viết `fetchApiStatus`, `StatusPage`, router và `main.tsx`.** Trang có tiêu đề `Lingo Play`; trạng thái nằm trong phần tử `role="status"`. Query dùng `retry: false` và `refetchInterval: 10_000`.
- [ ] **Step 5: Kiểm tra.** `npm run lint && npm run typecheck && npm test && npm run build`. Expected: tất cả qua.

---

### Task 5: README và kiểm tra từ bản cài sạch

**Files:**
- Create: `README.md`

- [ ] **Step 1: Viết README** bằng tiếng Việt: yêu cầu cài đặt, các bước chạy lần đầu, bảng script, cấu trúc thư mục, bảng biến môi trường, định dạng lỗi, lý do chọn các phiên bản chính, hạn chế đã biết.
- [ ] **Step 2: Kiểm tra bản sạch.** Sao chép repo vào thư mục tạm, bỏ `node_modules`, `dist`, `.env` và `src/generated`. Làm đúng theo README với database đang chạy, rồi chạy `npm ci`, `lint`, `format:check`, `typecheck`, `test`, `test:e2e`, `build`. Expected: tất cả qua.
- [ ] **Step 3: Chạy thật.** Mở API và web, kiểm tra trong trình duyệt:
  - Bình thường: `API sẵn sàng`.
  - Sau `docker compose stop`: `Database không khả dụng`, API vẫn chạy, `/health/live` trả 200.
  - Sau `npm run db:up`: `API sẵn sàng` mà không khởi động lại API.
  - Dừng API: `Không kết nối được API`.
- [ ] **Step 4: Tổng kết.** Đối chiếu từng tiêu chí hoàn thành trong spec, chạy `npm audit`, liệt kê file đã tạo và hạn chế còn lại. Hỏi người dùng có muốn commit không.
