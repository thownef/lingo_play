# Lingo Play

Nền tảng học tiếng Anh qua video YouTube. Hiện mới có phần nền (Milestone 0): API NestJS, web React và PostgreSQL. Trang web chỉ hiển thị trạng thái của API; chưa có tính năng học, đăng nhập hay bảng dữ liệu.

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

3. Chuẩn bị database, chọn một cách:

   - **PostgreSQL trên máy:** tạo database `lingo_play`, rồi sửa `DATABASE_URL` trong `.env` cho đúng user, mật khẩu và cổng. Không cần sửa các biến `POSTGRES_*`.
   - **Docker:** giữ nguyên `.env` và chạy `npm run db:up`.

4. Chạy API và web:

   ```bash
   npm run dev
   ```

`Ctrl+C` dừng cả hai. Muốn tách log khi debug, chạy `npm run dev:server` và `npm run dev:client` ở hai terminal riêng.

Địa chỉ của API dưới đây dùng cổng mặc định; đổi `PORT` trong `.env` thì cổng đổi theo.

| Địa chỉ                            | Nội dung                              |
| ---------------------------------- | ------------------------------------- |
| http://localhost:5173              | Trang web                             |
| http://localhost:3001/health/live  | API còn chạy không                    |
| http://localhost:3001/health/ready | API và database có phục vụ được không |

Trang web hiện tiêu đề "Lingo Play" và **API sẵn sàng**. Trang tự kiểm tra lại định kỳ, và có thể hiện:

| Thông báo               | Ý nghĩa                                                   |
| ----------------------- | --------------------------------------------------------- |
| Đang kiểm tra…          | Chưa có kết quả đầu tiên                                  |
| API sẵn sàng            | API và database đều hoạt động                             |
| Database không khả dụng | API chạy nhưng không dùng được database                   |
| Không kết nối được API  | API chưa chạy, không trả lời trong 5 giây hoặc trả lời lạ |

API vẫn khởi động được khi database đang tắt, và tự nối lại khi database trở lại.

## Các script

| Lệnh                           | Việc làm                                                            |
| ------------------------------ | ------------------------------------------------------------------- |
| `npm run dev`                  | Chạy API và web; một bên thoát thì bên kia cũng dừng                |
| `npm run dev:server`           | Sinh Prisma client, chạy API và tự khởi động lại khi mã thay đổi    |
| `npm run dev:client`           | Chạy web bằng Vite ở cổng 5173                                      |
| `npm run db:up`                | Khởi động PostgreSQL bằng Docker (tùy chọn)                         |
| `npm run db:down`              | Dừng và xóa container PostgreSQL; dữ liệu trong volume được giữ lại |
| `npm run lint`                 | ESLint                                                              |
| `npm run format`               | Định dạng lại mã bằng Prettier                                      |
| `npm run format:check`         | Kiểm tra định dạng, không sửa file                                  |
| `npm run typecheck`            | Kiểm tra kiểu                                                       |
| `npm test`                     | Unit test của API và web, không cần database                        |
| `npm run test:e2e`             | Test e2e của API, cần database đang chạy                            |
| `npm run build`                | Build API và web vào `dist`                                         |
| `npm run start -w apps/server` | Chạy API đã build (cần `npm run build` trước)                       |

`test:e2e` tạm đổi múi giờ mặc định của user, chỉ trong database của dự án, rồi đặt lại. Chỉ chạy với database local.

## Cấu trúc thư mục

```text
apps/server/                      API NestJS
  src/config/                  kiểm tra biến môi trường
  src/common/http/             định dạng lỗi chung
  src/infrastructure/database/ kết nối PostgreSQL qua Prisma
  src/health/                  health check
  src/generated/               Prisma client được sinh ra, không commit
  prisma/schema.prisma         schema (chưa có model)
  test/                        test e2e
apps/client/                      web React
  src/app/                     router
  src/features/status/         trang trạng thái
docs/                          tài liệu thiết kế và kế hoạch
docker-compose.yml             PostgreSQL local
.env.example                   mẫu cấu hình
```

Unit test nằm cạnh file nguồn: `*.spec.ts` (API), `*.test.tsx` (web).

Vite chuyển tiếp `/api/*` tới API (cổng lấy từ `PORT`) và bỏ tiền tố `/api`, nên trình duyệt chỉ thấy một origin và chưa cần CORS.

## Biến môi trường

Một file `.env` ở thư mục gốc, dùng chung cho Docker Compose và API. Không commit file này. Biến đã đặt sẵn trong shell được ưu tiên hơn file. Đổi `.env` thì phải khởi động lại API và web.

| Biến                | Dùng bởi    | Mặc định      | Ghi chú                                 |
| ------------------- | ----------- | ------------- | --------------------------------------- |
| `NODE_ENV`          | API         | `development` | `development`, `test` hoặc `production` |
| `PORT`              | API         | `3001`        | Web cũng đọc biến này để gọi API        |
| `DATABASE_URL`      | API, Prisma | bắt buộc      | Giao thức `postgres` hoặc `postgresql`  |
| `POSTGRES_USER`     | Compose     | bắt buộc      |                                         |
| `POSTGRES_PASSWORD` | Compose     | bắt buộc      | Chỉ có tác dụng khi tạo volume lần đầu  |
| `POSTGRES_DB`       | Compose     | bắt buộc      |                                         |

Nếu dùng Docker, `DATABASE_URL` phải khớp với ba biến `POSTGRES_*`; nếu không, ba biến này không có tác dụng. Cấu hình sai thì API dừng ngay và nêu tên biến, không in giá trị.

## Thời gian: luôn là UTC

Mọi mốc thời gian (`createdAt`, `updatedAt`, `expiresAt`…) được lưu theo UTC. API trả ISO 8601 có hậu tố `Z`. Web chỉ đổi sang giờ địa phương khi hiển thị.

Khi thêm model Prisma (từ Milestone 1), cột thời gian phải ghi rõ kiểu:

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

Ngoài ra: mở kết nối, hoặc chờ một kết nối trống trong pool, tối đa 2 giây, readiness trả 503 sau 2 giây, và khi tắt API chỉ chờ database 5 giây.

Tham số cùng tên trong `DATABASE_URL` (ví dụ `?statement_timeout=60000`) sẽ **thay** các giá trị trên, nên đừng thêm nếu không chủ ý. Công việc chạy lâu (migration dữ liệu, báo cáo, job nền) cần một kết nối riêng với timeout riêng, không nới timeout của API.

## Định dạng lỗi

Mọi lỗi của API có cùng một dạng:

```json
{
  "statusCode": 503,
  "code": "DATABASE_UNAVAILABLE",
  "message": "Database is unavailable",
  "path": "/health/ready",
  "timestamp": "2026-12-29T12:00:00.000Z"
}
```

- `details` là trường tùy chọn, dành cho lỗi validation.
- `path` không chứa query string.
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
| Zod              | Kiểu suy ra từ schema, dùng được ở cả API và web                                                          |
| npm workspaces   | Đủ cho hai ứng dụng, không cần thêm công cụ                                                               |

Chi tiết: `docs/superpowers/specs/2026-12-29-project-foundation-design.md`.

## Hạn chế đã biết

- Jest cần cờ thử nghiệm `--experimental-vm-modules` của Node để nạp NestJS 12 (chỉ có ESM). Cảnh báo `ExperimentalWarning` bị tắt trong các script test.
- Script dùng cú pháp POSIX, không chạy được trên Windows `cmd`.
- API tìm `.env` theo đường dẫn tương đối `../../.env` từ `apps/server`. Hãy khởi động API bằng các script npm ở trên.
- Web coi mọi HTTP 503 là "Database không khả dụng". Nếu sau này có gateway đứng trước API, 503 của gateway cũng bị hiển thị như vậy.
- Chưa có model nên migration chưa được thử.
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

**Trang web báo "Database không khả dụng".** Kiểm tra PostgreSQL có đang chạy và `DATABASE_URL` có đúng không, rồi xem log của API: dòng `WARN` cho biết nguyên nhân.
