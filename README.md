# Lingo Play

Nền tảng học tiếng Anh qua video YouTube. Hiện có phần nền (API NestJS, web React, PostgreSQL) và tài khoản: đăng ký, đăng nhập, giữ đăng nhập, đăng xuất. Chưa có tính năng học.

## Yêu cầu cài đặt

- Node 26, từ 26.15.1 trở lên (`>=26.15.1 <27`, xem `.nvmrc`). npm đi kèm Node. Sai phiên bản thì `npm ci` dừng với lỗi `EBADENGINE`.
- PostgreSQL 17, cài trực tiếp trên máy (ví dụ DBngin) hoặc chạy bằng Docker.
- macOS hoặc Linux (các script dùng cú pháp POSIX).

## Chạy lần đầu

Chạy các lệnh ở thư mục gốc của repo.

1. Kiểm tra phiên bản Node, rồi cài đặt:

   ```bash
   node -v
   npm ci
   ```

2. Tạo file cấu hình:

   ```bash
   cp .env.example .env
   ```

3. Tạo secret để ký access token, rồi dán kết quả vào `JWT_ACCESS_SECRET` trong `.env`:

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
   ```

4. Chuẩn bị PostgreSQL, chọn một cách. `.env.example` cố ý để trống các giá trị này, nên bạn phải tự điền vào `.env`:

   - **PostgreSQL trên máy:** điền `DATABASE_URL` với user, mật khẩu, cổng của bạn và tên database `lingo_play`. Để trống các biến `POSTGRES_*`.
   - **Docker:** tự chọn và điền `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, rồi điền `DATABASE_URL` khớp với chúng, cổng 5432. Sau đó chạy `npm run db:up`.

   `DATABASE_URL` có dạng `postgresql://<user>:<mật khẩu>@localhost:<cổng>/<database>`. Ký tự đặc biệt trong mật khẩu phải được mã hóa kiểu URL, ví dụ `@` thành `%40`.

5. Tạo các bảng. Lệnh này tạo luôn database nếu chưa có và user có quyền:

   ```bash
   npm run db:deploy
   ```

6. Chạy API và web:

   ```bash
   npm run dev
   ```

`Ctrl+C` dừng cả hai. Muốn tách log khi debug, chạy `npm run dev:server` và `npm run dev:client` ở hai terminal riêng.

Địa chỉ của API dưới đây dùng cổng mặc định; đổi `PORT` trong `.env` thì cổng đổi theo.

| Địa chỉ                                | Nội dung                                            |
| -------------------------------------- | --------------------------------------------------- |
| http://localhost:5173                  | Trang chính; chưa đăng nhập thì chuyển tới `/login` |
| http://localhost:5173/register         | Đăng ký                                             |
| http://localhost:3001/api/docs         | Swagger, chỉ có khi `NODE_ENV=development`          |
| http://localhost:3001/api/health/live  | API còn chạy không                                  |
| http://localhost:3001/api/health/ready | API và database có phục vụ được không               |

API vẫn khởi động được khi database đang tắt, và tự nối lại khi database trở lại.

## Các script

| Lệnh                           | Việc làm                                                            |
| ------------------------------ | ------------------------------------------------------------------- |
| `npm run dev`                  | Chạy API và web; một bên thoát thì bên kia cũng dừng                |
| `npm run dev:server`           | Sinh Prisma client, chạy API và tự khởi động lại khi mã thay đổi    |
| `npm run dev:client`           | Chạy web bằng Vite ở cổng 5173                                      |
| `npm run db:deploy`            | Áp dụng các migration chưa chạy; tạo database nếu chưa có           |
| `npm run db:migrate`           | Tạo và áp dụng migration mới sau khi sửa `schema.prisma`            |
| `npm run db:up`                | Khởi động PostgreSQL bằng Docker (tùy chọn)                         |
| `npm run db:down`              | Dừng và xóa container PostgreSQL; dữ liệu trong volume được giữ lại |
| `npm run lint`                 | ESLint                                                              |
| `npm run format`               | Định dạng lại mã bằng Prettier                                      |
| `npm run format:check`         | Kiểm tra định dạng, không sửa file                                  |
| `npm run typecheck`            | Kiểm tra kiểu                                                       |
| `npm test`                     | Unit test của API và web, không cần database                        |
| `npm run test:e2e`             | Test e2e của API, cần PostgreSQL đang chạy                          |
| `npm run build`                | Build API và web vào `dist`                                         |
| `npm run start -w apps/server` | Chạy API đã build (cần `npm run build` trước)                       |

Đặt tên cho migration mới: `npm run db:migrate -- --name ten_migration`. Lệnh này tạo rồi xóa một database tạm, nên user cần quyền tạo database. Chỉ dùng khi phát triển; ở nơi khác dùng `db:deploy`.

Tên bảng và cột trong database là `snake_case`: thêm `@@map("ten_bang")` cho mỗi model và `@map("ten_cot")` cho mỗi field nhiều từ. Có e2e test báo lỗi nếu quên.

`test:e2e` không dùng database phát triển. Nó lấy `DATABASE_URL`, thêm `_test` vào tên database (`lingo_play_test`), tự tạo database đó và chạy migration. Test thêm và xóa dữ liệu, và tạm đổi múi giờ mặc định của user trong database này rồi đặt lại. Chỉ chạy với PostgreSQL local. Đừng đặt tên database phát triển kết thúc bằng `_test`, vì khi đó `test:e2e` sẽ dùng thẳng database đó.

## Cấu trúc thư mục

```text
apps/server/                      API NestJS
  src/config/                  kiểm tra biến môi trường
  src/common/                  dùng chung cho mọi module
    decorators/                @Public(), @CurrentUser()
    filters/                   định dạng lỗi
    pipes/                     kiểm tra dữ liệu gửi lên
  src/infrastructure/database/ kết nối PostgreSQL qua Prisma
  src/modules/                 các tính năng, mỗi thư mục một module
    auth/                      đăng ký, đăng nhập, phiên, token, guard
    users/                     người dùng
    health/                    health check
  src/docs/                    Swagger
  src/generated/               Prisma client được sinh ra, không commit
  prisma/schema.prisma         schema
  prisma/migrations/           migration, phải commit
  test/                        test e2e
apps/client/                      web React
  src/routes/                  router, chặn trang theo đăng nhập
    modules/                   route của từng tính năng
  src/modules/                 các tính năng, mỗi thư mục một module
    auth/                      pages, components, core (schema của form), utils
    home/                      trang chính
  src/plugins/axios/           cấu hình Axios, gắn token, đổi lỗi
  src/shared/                  dùng chung cho mọi module
    components/                ô nhập liệu, màn hình chờ
    providers/                 trạng thái đăng nhập, useAuth()
    core/enum/                 đường dẫn, trạng thái, mã lỗi
    services/                  ApiService, phiên đăng nhập, làm mới token
    store/                     phiên đăng nhập, chỉ trong bộ nhớ
    utils/                     hàm nhỏ
  src/static-pages/            trang 404
  src/styles/                  CSS chung
  src/test/                    công cụ dùng chung cho test
docs/                          tài liệu thiết kế và kế hoạch
AGENTS.md                      quy tắc cho AI agent; mỗi app có thêm một file riêng
CLAUDE.md                      trỏ tới AGENTS.md cho Claude Code; chỉ sửa AGENTS.md
docker-compose.yml             PostgreSQL local
.env.example                   mẫu cấu hình
```

Trong một module, các file chính (`auth.module.ts`, `auth.controller.ts`, `auth.service.ts`, `auth.schemas.ts`) nằm ngoài cùng. Phần phụ trợ chia vào thư mục con theo vai trò: `guards/`, `services/`, `utils/`. Module nhỏ để phẳng, không tạo thư mục rỗng. Module không import ngược từ `auth`; thứ dùng chung nằm ở `common/`.

Ở web, mỗi module chia theo vai trò khi cần: `pages/<trang>/index.tsx`, `components/`, `core/`, `services/`, `utils/`. Thứ chỉ một module dùng thì để trong module đó; `shared/` không import từ `modules/`. File chứa component đặt tên PascalCase, trừ `index.tsx`. Import khác thư mục dùng `@/`, trỏ tới `apps/client/src`.

Đường dẫn, trạng thái và mã lỗi lấy từ enum trong `shared/core/enum`, ví dụ `PagePath.LOGIN`, `AuthStatus.ANONYMOUS`. Enum chỉ một module dùng thì đặt ở `modules/<tên>/core/enum`.

Gọi API bằng `ApiService` (`shared/services/api.service.ts`) trong hàm của `useQuery` hoặc `useMutation`; nó trả về thẳng nội dung response. Component không gọi Axios hay `fetch` trực tiếp. Link API nằm trong file service dùng nó, dưới hằng `BASE_URL`, không ghi `/api` và không có `/` ở đầu (`'auth'`, `'videos'`), vì Axios tự thêm `/api`. Lỗi luôn là `ApiError` (có `code`) hoặc `NetworkError`, không phải `AxiosError`.

Unit test nằm cạnh file nguồn: `*.spec.ts` (API), `*.test.ts` và `*.test.tsx` (web).

Mọi đường dẫn của API bắt đầu bằng `/api`, do server đặt. Khi phát triển, Vite chuyển tiếp `/api/*` nguyên vẹn tới API (cổng lấy từ `PORT`), nên trình duyệt chỉ thấy một origin và không cần CORS.

## Đăng nhập và bảo vệ API

- Access token là JWT 15 phút, web chỉ giữ trong bộ nhớ. Refresh token nằm trong cookie HttpOnly, đổi mới sau mỗi lần dùng; một lần đăng nhập kéo dài tối đa 90 ngày.
- Mọi route đều yêu cầu đăng nhập, trừ khi được đánh dấu `@Public()`. Controller lấy người gọi bằng `@CurrentUser()`; không tin user ID do client gửi.
- Thử API trong Swagger: gọi `login`, chép `accessToken`, bấm **Authorize** rồi dán vào.
- Đăng nhập, đăng ký và làm mới token bị giới hạn số lần theo IP. Quá giới hạn thì API trả 429.

## Biến môi trường

Một file `.env` ở thư mục gốc, dùng chung cho Docker Compose và API. Không commit file này. Biến đã đặt sẵn trong shell được ưu tiên hơn file. Đổi `.env` thì phải khởi động lại API và web.

| Biến                | Dùng bởi    | Mặc định                 | Ghi chú                                              |
| ------------------- | ----------- | ------------------------ | ---------------------------------------------------- |
| `NODE_ENV`          | API         | bắt buộc                 | `development`, `test` hoặc `production`              |
| `HOST`              | API         | `127.0.0.1`              | Địa chỉ API lắng nghe; trong container cần `0.0.0.0` |
| `PORT`              | API         | `3001`                   | Web cũng đọc biến này để gọi API                     |
| `DATABASE_URL`      | API, Prisma | bắt buộc                 | Giao thức `postgres` hoặc `postgresql`               |
| `JWT_ACCESS_SECRET` | API         | bắt buộc                 | Ít nhất 32 ký tự; lệnh tạo ở mục "Chạy lần đầu"      |
| `POSTGRES_USER`     | Compose     | bắt buộc nếu dùng Docker |                                                      |
| `POSTGRES_PASSWORD` | Compose     | bắt buộc nếu dùng Docker | Chỉ có tác dụng khi tạo volume lần đầu               |
| `POSTGRES_DB`       | Compose     | bắt buộc nếu dùng Docker |                                                      |

Nếu dùng Docker, `DATABASE_URL` phải khớp với ba biến `POSTGRES_*`; nếu không, ba biến này không có tác dụng. Cấu hình sai thì API dừng ngay và nêu tên biến, không in giá trị. Đổi `JWT_ACCESS_SECRET` làm mọi access token đang dùng hết hiệu lực; web tự làm mới, không ai phải đăng nhập lại.

## Thời gian: luôn là UTC

Mọi mốc thời gian (`createdAt`, `updatedAt`, `expiresAt`…) được lưu theo UTC. API trả ISO 8601 có hậu tố `Z`. Web chỉ đổi sang giờ địa phương khi hiển thị.

Khi thêm model Prisma, cột thời gian phải ghi rõ kiểu:

```prisma
createdAt DateTime @default(now()) @db.Timestamptz(3)
```

- Nếu không ghi, Prisma tạo cột `timestamp(3)` không có múi giờ.
- Driver adapter `@prisma/adapter-pg` đọc mọi `timestamptz` như giờ UTC và bỏ qua offset. Vì vậy API luôn ép múi giờ của session về `UTC`, kể cả khi `DATABASE_URL` hay cấu hình máy chủ đặt khác. Công cụ nối database ngoài API không được ép như vậy.

## Timeout của database

| Timeout                               | Giá trị | Bên thực thi  | Khi hết hạn                                     |
| ------------------------------------- | ------- | ------------- | ----------------------------------------------- |
| `statement_timeout`                   | 10 giây | PostgreSQL    | Câu lệnh chậm bị hủy, kết nối vẫn dùng được     |
| `idle_in_transaction_session_timeout` | 10 giây | PostgreSQL    | Đóng session bị bỏ quên giữa transaction        |
| `query_timeout`                       | 35 giây | Client (`pg`) | Chốt cuối khi máy chủ biến mất: client thôi chờ |

`query_timeout` chỉ làm client ngừng chờ, máy chủ không biết. Vì vậy nó phải dài hơn khoảng thời gian lâu nhất máy chủ còn giữ một transaction (chờ, chạy lệnh, chờ: 10 + 10 + 10 giây). Nếu ngắn hơn, pool có thể dùng lại một kết nối vẫn đang nằm trong transaction và các lệnh ghi sau đó bị mất.

Ngoài ra: mở kết nối, hoặc chờ một kết nối trống trong pool, tối đa 2 giây, readiness trả 503 sau 2 giây, và khi tắt API chỉ chờ database 5 giây. Pool có 10 kết nối; một transaction chờ kết nối tối đa 2 giây và chạy tối đa 5 giây.

Tham số cùng tên trong `DATABASE_URL` (ví dụ `?statement_timeout=60000`) sẽ **thay** các giá trị trên, nên đừng thêm nếu không chủ ý. Công việc chạy lâu (migration dữ liệu, báo cáo, job nền) cần một kết nối riêng với timeout riêng, không nới timeout của API.

## Định dạng lỗi

Mọi lỗi của API có cùng một dạng:

```json
{
  "code": "DATABASE_UNAVAILABLE",
  "message": "Database is unavailable"
}
```

- Client dựa vào `code`, không dựa vào `message`.
- `details` là trường tùy chọn, dành cho lỗi validation: danh sách `{ path, message }`, không lặp lại giá trị đã gửi.
- Mã trạng thái chỉ nằm ở HTTP status, không lặp lại trong nội dung.
- Lỗi không lường trước trả `INTERNAL_ERROR` và `Internal server error`; chi tiết chỉ có trong log của server.

## Vì sao chọn các phiên bản này

Phiên bản được ghim chính xác trong `package.json` và `package-lock.json`.

| Thành phần       | Lý do                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| Node 26          | Bản đã chọn cho dự án                                                                                     |
| TypeScript 6.0.3 | `typescript-eslint` đang dùng chỉ hỗ trợ TypeScript dưới 6.1                                              |
| PostgreSQL 17    | Migration thường rollback được; Prisma 8 đã ổn định cho PostgreSQL, còn với MySQL mới ở mức Early Access  |
| Prisma 7.10.1    | Nhiều tài liệu, API ổn định; Prisma 8 mới ra và đổi client cùng lệnh migration. Xem lại trước Milestone 7 |
| Jest (API)       | Yêu cầu của dự án                                                                                         |
| Vitest (web)     | Dùng chung cấu hình với Vite                                                                              |
| Axios            | Quen thuộc với người phát triển, có interceptor. TanStack Query vẫn lo cache và trạng thái tải            |
| Zod              | Kiểu suy ra từ schema, dùng được ở cả API và web                                                          |
| npm workspaces   | Đủ cho hai ứng dụng, không cần thêm công cụ                                                               |

Chi tiết: `docs/superpowers/specs/2026-12-29-project-foundation-design.md` (phần nền) và `docs/superpowers/specs/2026-12-29-authentication-design.md` (xác thực).

## Trước khi deploy

Dự án hiện chỉ chạy trên máy local. Trước khi đưa lên server:

- Có HTTPS, vì cookie đăng nhập có `Secure` và trình duyệt không gửi nó qua HTTP.
- Đặt `NODE_ENV=production`, `HOST` phù hợp và một `JWT_ACCESS_SECRET` riêng; chạy `npm run db:deploy` trước khi chạy API.
- Cấu hình `trust proxy` đúng với proxy thật (chưa có trong mã). Thiếu thì mọi người dùng bị tính chung một IP khi giới hạn số lần thử; tin quá rộng thì kẻ tấn công giả được IP.
- Quyết định có mở đăng ký cho mọi người không.
- Chạy từ hai server trở lên thì chuyển bộ đếm giới hạn sang Redis.

## Hạn chế đã biết

- Jest cần cờ thử nghiệm `--experimental-vm-modules` của Node để nạp NestJS 12 (chỉ có ESM). Cảnh báo `ExperimentalWarning` bị tắt trong các script test.
- Script dùng cú pháp POSIX, không chạy được trên Windows `cmd`.
- API tìm `.env` theo đường dẫn tương đối `../../.env` từ `apps/server`. Hãy khởi động API bằng các script npm ở trên.
- Đăng xuất ở một tab thì tab khác vẫn dùng được tới khi access token hết hạn, tối đa 15 phút.
- Chưa có chức năng quên hoặc đổi mật khẩu.
- Bộ đếm giới hạn số lần thử nằm trong bộ nhớ của API, mất khi khởi động lại.
- Script cài đặt của Prisma 7.10.1 coi Node 26 là chưa được hỗ trợ và chỉ in cảnh báo (thường bị npm ẩn đi), dù `engines` của package cho phép. Build và test vẫn chạy được.
- `npm ci` cảnh báo một số package có install script chưa được phê duyệt. Các script trong bảng trên chạy được mà không cần phê duyệt.
- `npm audit` (ngày 2026-12-29): 22 cảnh báo, gồm 4 mức high và 18 mức moderate.
  - High: `mysql2` và `effect`, đi theo package `prisma` 7.10.1 (CLI). `prisma` vẫn được cài khi `--omit=dev` vì `@prisma/client` khai báo nó, nhưng API không nạp hai thư viện này khi chạy và dự án không dùng MySQL.
  - Moderate: `glob` và `minimatch` trong bộ Jest, chỉ dùng khi test.
  - Cách sửa npm đề xuất đổi sang phiên bản major khác (Prisma 8) hoặc hạ Jest, nên chưa áp dụng. Không chạy `npm audit fix --force`.

## Xử lý sự cố

**Cổng 5432, 3001 hoặc 5173 đã bị dùng.** Tìm tiến trình đang giữ cổng (đổi số cổng cho phù hợp):

```bash
lsof -nP -iTCP:5432 -sTCP:LISTEN
```

Dừng tiến trình đó, thường là PostgreSQL cài trực tiếp trên máy (5432) hoặc một API/web còn chạy (3001, 5173). Web không tự chuyển sang cổng khác.

**Đổi `POSTGRES_PASSWORD` nhưng không có tác dụng (chỉ khi dùng Docker).** PostgreSQL chỉ đọc `POSTGRES_USER`, `POSTGRES_PASSWORD` và `POSTGRES_DB` khi khởi tạo volume. Nếu bạn cũng đổi mật khẩu trong `DATABASE_URL`, API sẽ báo database không khả dụng vì PostgreSQL vẫn dùng mật khẩu cũ. Cách đơn giản nhất là trả lại mật khẩu cũ ở cả `POSTGRES_PASSWORD` và `DATABASE_URL`. Tạo lại volume cũng được, nhưng sẽ **xóa toàn bộ dữ liệu local**.

**`/api/health/ready` trả 503.** Kiểm tra PostgreSQL có đang chạy và `DATABASE_URL` có đúng không, rồi xem log của API: dòng `WARN` cho biết nguyên nhân.

**API dừng với `Invalid environment variables: …`.** Các biến được nêu tên đang thiếu hoặc sai trong `.env`. So với bảng ở mục "Biến môi trường".

**Đăng ký hoặc đăng nhập báo "Đã có lỗi xảy ra", dù `/api/health/ready` trả 200.** Thường là chưa có bảng: chạy `npm run db:deploy`, rồi xem log của API nếu vẫn lỗi.

**Đăng nhập báo "Bạn đã thử quá nhiều lần".** Chờ một phút (đăng ký: 10 phút), hoặc khởi động lại API khi đang phát triển.
