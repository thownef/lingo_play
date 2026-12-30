# Milestone 0: Project Foundation – Design

Trạng thái: hướng tiếp cận đã được duyệt ngày 2026-12-29 (với Node 26).
Mục đánh dấu **[đề xuất]** là quyết định chi tiết bổ sung khi viết tài liệu, cần xem lại.

## Mục đích

Lingo Play là nền tảng học tiếng Anh qua video YouTube, ban đầu phục vụ cá nhân nhưng thiết kế cho nhiều người dùng. Milestone 0 dựng nền móng để các milestone sau chỉ tập trung vào nghiệp vụ. Đây cũng là dự án học tập, nên mỗi quyết định phải giải thích được.

## Mục tiêu

- Repo có API NestJS và web React, chạy và test được từ một bản cài sạch.
- API nối PostgreSQL qua Prisma, kiểm tra cấu hình khi khởi động.
- Có health check, định dạng lỗi chung, lint, format, type check và test.

## Ngoài phạm vi

- Xác thực, bảng dữ liệu, migration (Milestone 1).
- Redis, BullMQ, CI/CD, rate limit, Dockerfile cho ứng dụng.
- Module nghiệp vụ rỗng, package dùng chung, Swagger.
- React Hook Form: cài khi có form đầu tiên (Milestone 1).

## Phiên bản

| Thành phần | Phiên bản |
|---|---|
| Node | 26 LTS (`>=26.15.1 <27`) |
| TypeScript | 6.0.3 |
| NestJS | 12.7.6 (CLI 12.1.0, config 12.1.2) |
| Prisma, `@prisma/client`, `@prisma/adapter-pg` | 7.10.1 |
| PostgreSQL | 17 |
| Zod | 4.6.7 |
| Jest / ts-jest / Supertest | 30.5.2 / 29.4.16 / 7.3.2 |
| React / Vite / Vitest | 19.3.1 / 8.4.6 / 5.1.2 |
| Tailwind / React Router / TanStack Query | 4.3.5 / 8.5.5 / 5.109.0 |
| ESLint / typescript-eslint / Prettier | 10.17.0 / 8.79.0 / 3.10.3 |

Ghim phiên bản chính xác và commit `package-lock.json`.

## Các hướng đã cân nhắc

| Quyết định | Đã chọn | Phương án khác | Xem lại khi |
|---|---|---|---|
| Database | PostgreSQL 17: Prisma 8 đã ổn định, migration thường rollback được | MySQL 8.4: đủ cho MVP, nhưng Prisma 8 mới ở mức Early Access | – |
| Prisma | 7.10.1: nhiều tài liệu, API ổn định | 8.0.1: mới ra ngày 2026-12-22, đổi client và lệnh migration | Trước Milestone 7 |
| Test API | Jest, theo yêu cầu dự án | Vitest: hợp với ESM hơn | Jest không nạp được NestJS 12 |
| Test web | Vitest, dùng chung cấu hình Vite | Jest: phải cấu hình transform riêng | – |
| Validation | Zod: kiểu suy ra từ schema, dùng được cả hai phía | class-validator: quen thuộc hơn trong tài liệu NestJS | – |
| Monorepo | npm workspaces | pnpm, Turborepo, Nx | Build chậm hoặc có nhiều package |

## Cấu hình

- Một file `.env` ở thư mục gốc, dùng chung cho Compose và API. Chỉ commit `.env.example`.
- Biến của API: `NODE_ENV` (mặc định `development`), `PORT` (mặc định `3001`), `DATABASE_URL` (bắt buộc, giao thức `postgres` hoặc `postgresql`).
- Cấu hình sai thì API dừng ngay. Thông báo nêu tên biến, không in giá trị.

## Thời gian

Quy tắc đã chốt: mọi mốc thời gian (`createdAt`, `updatedAt`, `expiresAt`…) luôn lưu theo UTC.

- Cột dùng `TIMESTAMPTZ(3)`. Trong Prisma phải ghi rõ `@db.Timestamptz(3)`, vì `DateTime` mặc định thành `TIMESTAMP(3)` không có múi giờ.
- Kết nối từ API đặt `timezone=UTC`, không phụ thuộc cấu hình máy chủ.
- API trả ISO 8601 có hậu tố `Z`. Web chỉ đổi sang giờ địa phương khi hiển thị.
- Từ Milestone 1, có test kiểm tra không cột nào dùng `timestamp without time zone`.
- "Hôm nay" và chuỗi ngày học phải tính theo múi giờ của người dùng. Quyết định cách lưu múi giờ khi thiết kế tính năng cần đến nó.

## Hành vi API

| Endpoint | Database chạy | Database hỏng |
|---|---|---|
| `GET /health/live` | 200 `{"status":"ok"}` | 200 `{"status":"ok"}` |
| `GET /health/ready` | 200 `{"status":"ok","checks":{"database":"up"}}` | 503, định dạng lỗi chung |

- **[đề xuất]** API vẫn khởi động khi database hỏng và tự phục hồi khi database trở lại.
- **[đề xuất]** Kiểm tra database hết hạn sau 2 giây, để readiness không bị treo.
- **[đề xuất]** Không dùng `@nestjs/terminus`: hiện chỉ có một phép kiểm tra. Xem lại khi thêm Redis.

**[đề xuất]** Định dạng lỗi chung:

```json
{
  "code": "DATABASE_UNAVAILABLE",
  "message": "Database is unavailable"
}
```

- Trường `details` là tùy chọn, dành cho lỗi validation.
- Không có `statusCode`, `path`, `timestamp` (bỏ ngày 2026-12-30): HTTP status đã có mã, còn hai trường kia không ai dùng.
- Lỗi không lường trước trả `INTERNAL_ERROR` và `Internal server error`. Chi tiết chỉ ghi vào log phía server.

## Web

- **[đề xuất]** Vite chuyển tiếp `/api/*` tới API trên localhost, cổng lấy từ `PORT` trong `.env` (mặc định 3001), và bỏ tiền tố `/api`. Trình duyệt chỉ thấy một origin, nên chưa cần CORS, và cookie refresh token ở Milestone 1 sẽ đơn giản hơn.
- Trang `/` hiển thị một trong bốn trạng thái: đang kiểm tra, sẵn sàng, database không khả dụng, không kết nối được API.
- **[đề xuất]** Giao diện dùng tiếng Việt.

## Hạ tầng cục bộ

API dùng PostgreSQL 17 bất kỳ theo `DATABASE_URL`, ví dụ bản cài trực tiếp trên máy. Compose là lựa chọn thay thế: chỉ mở trên `127.0.0.1:5432`, có healthcheck và named volume.

## Rủi ro

- **Jest với NestJS 12 (ESM-only):** thử đầu tiên. Nếu hỏng, dừng và hỏi trước khi chuyển sang Vitest.
- **Prisma chưa có model:** nếu không sinh được client, dừng và hỏi; không thêm bảng giả.

## Tiêu chí hoàn thành

- `npm ci`, lint, format check, type check, test, e2e và build đều qua từ bản cài sạch.
- Cả hai ứng dụng khởi động được và trang web hiển thị đúng trạng thái.
- Tắt database: `/health/live` trả 200, `/health/ready` trả 503. Bật lại: `/health/ready` trả 200 mà không cần khởi động lại API.
- README đủ để người mới cài đặt.
- Không commit nếu chưa có phép.
