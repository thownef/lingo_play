# Milestone 1: Xác thực

- **Ngày:** 2026-12-29
- **Trạng thái:** đã triển khai và đã kiểm tra trên trình duyệt thật
- **Nền tảng:** [Milestone 0](2026-12-29-project-foundation-design.md)

Mục ghi **[đề xuất]** là quyết định của người thiết kế, chưa được chủ dự án nói rõ. Các mục còn lại đến từ yêu cầu ban đầu hoặc đã được chốt.

## Mục đích

Mỗi người có tài khoản riêng, và server luôn biết chắc ai đang gọi. Video, từ vựng và flashcard ở các milestone sau dựa vào đó để tách dữ liệu từng người. Ban đầu phục vụ một người, nhưng phải mở được cho nhiều người.

## Phạm vi

**Có:** đăng ký, đăng nhập, đăng xuất, làm mới token (rotation), thu hồi phiên, xem hồ sơ của mình, guard, giới hạn số lần thử, các trang tương ứng trên client, integration test.

**Không có:** deploy, quên hoặc đổi mật khẩu, xác minh email, đăng nhập Google, phân quyền admin, sửa hồ sơ, danh sách thiết bị, xóa tài khoản, Redis.

**Không được xảy ra:**
- Mật khẩu hoặc token xuất hiện trong database (dạng gốc), log hay thông báo lỗi.
- Server tin một user ID do client gửi lên.
- Test xóa hoặc sửa dữ liệu trong database phát triển.
- Người dùng thật bị đăng xuất chỉ vì mở hai tab.

## Các hướng đã xét

| Hướng | Đánh đổi | Kết quả |
|---|---|---|
| **A. Access token trong bộ nhớ, refresh token trong cookie HttpOnly** | Nhiều phần phải làm đúng; phiên bị thu hồi vẫn gọi API được tối đa 15 phút | **Đã chọn:** đúng yêu cầu ban đầu, dùng lại được cho ứng dụng di động |
| B. Cả hai token trong cookie | Client đơn giản hơn, nhưng phải chống CSRF cho mọi API ghi dữ liệu | Không chọn |
| C. Session trong database | Ít code nhất, thu hồi ngay, nhưng mỗi request phải tra database | Không chọn; cân nhắc lại nếu cần thu hồi tức thì |

## Dữ liệu

Mọi khóa chính là UUID (**[đề xuất]** v7, `@default(uuid(7)) @db.Uuid`, để index ghi tuần tự). Mọi cột thời gian là `@db.Timestamptz(3)`.

**User**

| Trường | Quy tắc |
|---|---|
| `email` | unique; cắt khoảng trắng và đổi sang chữ thường trước khi lưu và tra cứu; tối đa 254 ký tự |
| `passwordHash` | chuỗi Argon2id đầy đủ, gồm salt và tham số |
| `displayName` | **[đề xuất]** 1–50 ký tự sau khi cắt khoảng trắng |
| `timezone` | **[đề xuất]** tên IANA, ví dụ `Asia/Ho_Chi_Minh`; client lấy từ trình duyệt; server kiểm tra hợp lệ. Trình duyệt báo độ lệch (`+07:00`) hoặc tên không hợp lệ (`Etc/Unknown`) thì client gửi `UTC`, để người đó vẫn đăng ký được |
| `createdAt`, `updatedAt` | |

**Tên trong database:** `snake_case`, bảng số nhiều (`users`, `sessions`, `refresh_tokens`; cột `password_hash`), gán bằng `@@map` và `@map`. Code TypeScript vẫn dùng `camelCase` như trong các bảng ở đây. Có e2e test báo lỗi nếu quên.

**Session** — **[đề xuất]** bảng này không có trong danh sách ban đầu. Một dòng là một lần đăng nhập trên một trình duyệt.

| Trường | Quy tắc |
|---|---|
| `userId` | FK, xóa theo User; có index |
| `expiresAt` | 90 ngày từ lúc đăng nhập, không gia hạn |
| `revokedAt` | null khi còn hiệu lực |
| `generation` | số thứ tự của lượt token hiện tại, bắt đầu từ 1 |
| `rotatedAt` | lúc `generation` thay đổi lần cuối |
| `createdAt` | |

**RefreshToken**

| Trường | Quy tắc |
|---|---|
| `sessionId` | FK, xóa theo Session; có index |
| `tokenHash` | SHA-256, unique |
| `expiresAt` | 30 ngày từ lúc cấp, nhưng không vượt `Session.expiresAt` |
| `generation` | lượt mà token này thuộc về |
| `createdAt` | |

**Vì sao cần `Session`:** nếu chỉ có `RefreshToken`, đăng xuất phải thu hồi mọi token của phiên. Một lần làm mới chạy cùng lúc có thể chèn token mới ngay sau đó, và token ấy sống sót. Với `Session`, thu hồi là sửa một dòng, và mọi token của phiên hết hiệu lực dù được chèn lúc nào.

**Dọn dẹp [đề xuất]:** mỗi lần đăng nhập, xóa các phiên của chính người đó đã hết hạn hoặc bị thu hồi quá 30 ngày. Chưa cần job nền.

## Token

| | Access token | Refresh token |
|---|---|---|
| Dạng | JWT, HS256 | 32 byte ngẫu nhiên, base64url |
| Thời hạn | 15 phút | 30 ngày; cả phiên tối đa 90 ngày |
| Client giữ ở | Biến trong bộ nhớ, không `localStorage` | Cookie HttpOnly, JavaScript không đọc được |
| Server giữ | Không lưu | Chỉ lưu SHA-256 |

- JWT chứa `sub` (user ID), `sid` (session ID), `iss` = `lingo-play`, `iat`, `exp`. Khi xác minh phải ép đúng HS256 và `iss`.
- Refresh token dùng SHA-256 thay vì Argon2 vì nó đã là 256 bit ngẫu nhiên, không thể đoán như mật khẩu.
- Guard chỉ xác minh JWT, không tra database. Vì vậy phiên đã thu hồi vẫn gọi API được tới khi access token hết hạn.

**Cookie [đề xuất]:** tên `lingo_refresh`; `HttpOnly`; `SameSite=Strict`; `Path=/api/auth`; `Secure` trừ khi `NODE_ENV` là `development` hoặc `test`; thời hạn khớp với token. Tên phải riêng vì cookie không tách theo cổng: mọi dự án trên `localhost` dùng chung.

**CSRF:** cookie chỉ có tác dụng ở `/api/auth/refresh` và `/api/auth/logout`, và `SameSite=Strict` chặn request từ site khác. Không bật CORS, và API chỉ nhận body JSON; phải tắt bộ đọc `urlencoded` mà NestJS bật sẵn, vì form từ site khác gửi được kiểu này. Không thêm CSRF token.

## Làm mới token

Chạy trong một transaction:

1. Tìm token theo hash. Không thấy, token hết hạn, hoặc phiên hết hạn hay bị thu hồi: từ chối.
2. Tăng `Session.generation` thêm 1 và đặt `rotatedAt`, với điều kiện `generation` của phiên còn bằng của token và phiên chưa bị thu hồi. Đây là một câu `UPDATE` có điều kiện, nên chỉ một request thắng.
3. **Thắng:** cấp refresh token thuộc lượt mới.
4. **Thua, token thuộc lượt ngay trước và `rotatedAt` cách đây không quá 10 giây:** coi là hai tab chạy cùng lúc hoặc response bị mất trên mạng. Cấp thêm một token thuộc lượt hiện tại, **không** tăng lượt.
5. **Thua, các trường hợp khác:** coi là token bị đánh cắp. Thu hồi phiên, ghi log cảnh báo kèm user ID và session ID (không có token), rồi từ chối. Nếu phiên vừa bị đăng xuất thì chỉ từ chối, không ghi cảnh báo.

Transaction phải chạy ở mức `READ COMMITTED` (đặt rõ trong code): sau khi chờ một request khác, nó phải thấy được những gì request đó vừa commit.

Việc thu hồi ở bước 5 phải được commit. Ném lỗi bên trong transaction sẽ rollback mất nó.

**Vì sao đếm lượt thay vì đánh dấu từng token đã dùng:** nếu mỗi token tự theo dõi riêng, kẻ trộm dùng lại token trong 10 giây sẽ có một chuỗi token độc lập và không bao giờ bị phát hiện. Với một bộ đếm chung, hai bên phải dùng chung một dãy lượt: một bên làm mới thì token của bên kia thành cũ, và bị phát hiện ở lần làm mới kế tiếp.

**Đánh đổi [đề xuất]:**
- Kẻ trộm chỉ tránh được phát hiện nếu lần nào cũng làm mới trong vòng 10 giây sau người dùng thật.
- Máy mất mạng đúng lúc làm mới rồi quay lại sau hơn 10 giây sẽ phải đăng nhập lại.

## API

Mọi đường dẫn có tiền tố `/api` do server đặt, kể cả health check; Vite không cắt tiền tố nữa.

| Route | Đầu vào | Thành công |
|---|---|---|
| `POST /api/auth/register` | `email`, `password`, `displayName`, `timezone` | 201, `AuthResponse`, đặt cookie |
| `POST /api/auth/login` | `email`, `password` | 200, `AuthResponse`, đặt cookie |
| `POST /api/auth/refresh` | cookie | 200, `AuthResponse`, đặt cookie mới |
| `POST /api/auth/logout` | cookie | 204, thu hồi phiên, xóa cookie |
| `GET /api/users/me` | access token | 200, `User` |

`AuthResponse` là `{ accessToken, user }`. `User` là `{ id, email, displayName, timezone, createdAt }`, không bao giờ có `passwordHash`. Các response có token gửi kèm `Cache-Control: no-store`.

Đăng xuất luôn trả 204 và xóa cookie, kể cả khi không có cookie hoặc token đã hết hiệu lực.

| Lỗi | Status, `code` |
|---|---|
| Dữ liệu sai | 400 `VALIDATION_ERROR`, `details: [{ path, message }]`, không lặp lại giá trị đã gửi |
| Sai email hoặc mật khẩu | 401 `INVALID_CREDENTIALS`, không nói sai cái nào |
| Thiếu, sai hoặc hết hạn access token | 401 `UNAUTHORIZED` |
| Làm mới thất bại, mọi lý do | 401 `INVALID_REFRESH_TOKEN`, xóa cookie |
| Email đã đăng ký | 409 `EMAIL_TAKEN` |
| Thử quá nhiều | 429 `TOO_MANY_REQUESTS` |

- Đăng ký hai lần cùng lúc với một email: unique constraint quyết định, bên thua nhận 409 chứ không phải 500.
- `EMAIL_TAKEN` cho biết email đã có tài khoản. Chấp nhận, vì muốn giấu phải có xác minh email. Giới hạn số lần thử làm việc dò chậm lại.
- Đăng nhập với email không tồn tại vẫn chạy một lần Argon2 giả, để thời gian trả lời không tiết lộ email nào có thật.
- Token còn hạn nhưng User đã bị xóa: `GET /api/users/me` trả 401 `UNAUTHORIZED`.

## Mật khẩu

- 6–128 ký tự (bạn chọn mức 6 ngày 2026-12-30, trước đó là 12), không bắt buộc chữ hoa hay ký tự đặc biệt. **[đề xuất]** Đếm theo code point, sau khi chuẩn hóa NFKC, giống nhau ở server và client: một emoji đơn tính là một ký tự.
- Chuẩn hóa Unicode NFKC trước khi băm và kiểm tra. Cùng một mật khẩu tiếng Việt có thể được mã hóa khác nhau tùy bàn phím và hệ điều hành.
- Argon2id: bộ nhớ 19 MiB, 2 vòng, 1 luồng.
- Dùng `@node-rs/argon2`. Node 26 có sẵn `crypto.argon2`, nhưng nó trả byte thô, nên ta phải tự đóng gói và đọc lại salt cùng tham số.

## Bảo vệ route

- Guard toàn cục: mọi route yêu cầu đăng nhập, trừ route đánh dấu `@Public()`: health check và bốn route `/api/auth/*`. Quên đánh dấu thì bị chặn, không bị lộ.
- Controller lấy người dùng qua `@CurrentUser()`, trả `{ userId, sessionId }` từ JWT.
- Không dùng Passport: chỉ có một kiểu đăng nhập. Xem lại nếu thêm Google.

**Giới hạn theo IP [đề xuất]**, dùng `@nestjs/throttler`, bộ đếm trong bộ nhớ:

| Route | Giới hạn |
|---|---|
| `login` | 10 lần / phút |
| `register` | 5 lần / 10 phút |
| `refresh` | 60 lần / phút |

Khi vượt giới hạn, route bị chặn trọn một khoảng thời gian (1 hoặc 10 phút) tính từ lần bị từ chối đầu tiên, không phải tới khi khoảng cũ kết thúc. `Retry-After` báo đúng thời gian còn lại. `logout` không bao giờ bị giới hạn.

Bộ đếm mất khi khởi động lại và không chia sẻ giữa nhiều server; chuyển sang Redis khi chạy từ hai server.

## Cấu trúc server

- `auth`: đăng ký, đăng nhập, phiên, token, guard.
- `users`: tạo và đọc User. `auth` gọi `users`, không ngược lại.
- Service dùng Prisma trực tiếp, không có lớp Repository.
- Kiểm tra đầu vào bằng Zod qua `StandardSchemaValidationPipe` có sẵn trong NestJS 12.
- Chưa tạo package schema dùng chung **[đề xuất]**: hai form nhỏ chưa đáng thêm bước build cho cả CommonJS và Vite. Server là nơi quyết định; client kiểm tra để báo lỗi sớm. Xem lại ở Milestone 4.

**Cấu hình mới**

| Biến | Quy tắc |
|---|---|
| `JWT_ACCESS_SECRET` | bắt buộc, ít nhất 32 ký tự; README có lệnh tạo; `.env.example` không chứa giá trị dùng được |
| `NODE_ENV` | **[đề xuất]** bắt buộc, bỏ giá trị mặc định `development`; nếu quên đặt trên server thì ứng dụng dừng, thay vì âm thầm bỏ `Secure` và mở Swagger |
| `HOST` | mặc định `127.0.0.1`; container production cần `0.0.0.0` |

**Swagger [đề xuất]:** `/api/docs`, chỉ bật khi `NODE_ENV=development`, có nút nhập access token.

## Client

| Đường dẫn | Ai xem được |
|---|---|
| `/login`, `/register` | Chưa đăng nhập; đã đăng nhập thì về `/` |
| `/` | Đã đăng nhập; tạm hiển thị tên, email và nút đăng xuất |

- **Khi mở trang:** gọi `refresh` một lần để khôi phục đăng nhập. Trong lúc chờ hiện trạng thái tải, không nháy trang đăng nhập. Nhận 401 lúc này chỉ có nghĩa là chưa đăng nhập; chỉ trang cần đăng nhập mới chuyển về `/login`.
- **Trang `/status`** đã bỏ ngày 2026-12-30; xem tình trạng API qua `/api/health/ready`.
- **Khi API trả 401 `UNAUTHORIZED`:** làm mới một lần rồi gửi lại request đúng một lần. Nhiều request cùng lỗi trong một tab dùng chung một lần làm mới.
- **Nhiều tab:** mọi tab dùng chung một cookie, nên làm mới, đăng nhập và đăng xuất lần lượt chạy qua Web Locks (`lingo-play:auth`). Mỗi tab chờ tối đa 15 giây, lâu hơn request dài nhất, rồi báo lỗi như lỗi mạng. Trình duyệt chỉ có Web Locks trên HTTPS và `localhost`; ở nơi khác chỉ các lời gọi trong cùng một tab chờ nhau.
- **Timeout:** request làm mới chờ 5 giây, các request khác 10 giây. Server còn nhận token cũ trong 10 giây, nên bỏ cuộc sau 5 giây vẫn kịp thử lại mà không bị coi là dùng lại token bị trộm.
- **Làm mới trả về người dùng khác** (tab khác đã đổi tài khoản): không gửi lại request, xóa cache và tải lại trang chủ. Nếu không, dữ liệu của người này có thể bị ghi vào tài khoản người kia.
- **Làm mới trả 401 khi đang đăng nhập:** xóa trạng thái, về `/login`, đăng nhập xong quay lại trang đang xem. Chỉ quay lại đường dẫn nội bộ.
- **Làm mới lỗi mạng, 429 hoặc 5xx:** không coi là đã đăng xuất; hiện lỗi và nút thử lại.
- **Đăng nhập và đăng xuất:** xóa cache TanStack Query, để người sau không thấy dữ liệu người trước.
- **Đăng xuất lỗi mạng:** báo lỗi và giữ nguyên trạng thái, vì cookie vẫn còn.
- Form dùng React Hook Form và Zod, thông báo tiếng Việt, dựa vào `code` chứ không dựa vào `message` của server. Có nhãn, `autocomplete` đúng để trình quản lý mật khẩu hoạt động, và nút gửi bị khóa khi đang gửi.

**Giới hạn đã biết:**
- Đăng xuất ở một tab thì tab khác vẫn dùng được tới khi access token của nó hết hạn, tối đa 15 phút.
- Một tab còn hiện người dùng A trong khi cookie đã thuộc về B (B đăng nhập ở tab khác): bấm đăng xuất ở tab đó sẽ kết thúc phiên của B, vì server thu hồi phiên theo cookie.

## Việc còn lại từ Milestone 0, làm ở đây

- Ngắt database sau khi HTTP đã đóng, để request đang chạy không lỗi khi tắt server.
- Đặt rõ timeout của transaction và kích thước connection pool.
- Ghi log các `HttpException` 5xx.

## Test

**Database riêng [đề xuất]:** test dùng `lingo_play_test` trên cùng máy chủ PostgreSQL, tên suy ra từ `DATABASE_URL` cộng `_test`, tạo và cập nhật bằng migration. Test từ chối chạy nếu tên database không kết thúc bằng `_test`.

Integration test chạy với PostgreSQL thật, gồm:
- Đăng ký, đăng nhập, làm mới, đăng xuất: thành công và từng lỗi trong bảng trên.
- Hai hoặc ba request làm mới cùng lúc với một token: tất cả thành công, phiên còn hiệu lực.
- Dùng lại token cũ cùng lúc với một lần làm mới hợp lệ: phiên bị thu hồi, đúng một cảnh báo, token vừa cấp cũng bị từ chối.
- Dùng lại token cũ sau 10 giây: 401, và token mới nhất của phiên cũng bị từ chối.
- Token bị dùng lại trong 10 giây, rồi cả hai bên tiếp tục làm mới cách nhau hơn 10 giây: phiên bị thu hồi.
- Body `application/x-www-form-urlencoded` không đăng nhập được.
- Đăng xuất, rồi làm mới bằng token cũ trong vòng 10 giây: vẫn 401.
- Hai lần đăng ký cùng email cùng lúc: một 201, một 409.
- JWT hết hạn, sai chữ ký, sai `iss`, và `alg: none`: 401.
- Email khác hoa thường là cùng tài khoản; mật khẩu NFC và NFD là một.
- Database không chứa mật khẩu hay token dạng gốc; response và log cũng không.
- Route không đánh dấu `@Public()` bị chặn.
- Không cột nào có kiểu `timestamp without time zone`.

Thời gian trong test phải điều khiển được, không chờ thật 10 giây.

Client test: các luồng ở mục Client, gồm dùng chung một lần làm mới, phân biệt lỗi mạng với hết phiên, đổi tài khoản ở tab khác, và khách xem được `/register`.

## Hoàn thành khi

- Lint, format, type check, test, e2e và build đều qua.
- Trên trình duyệt thật: đăng ký, tải lại trang vẫn còn đăng nhập, đăng xuất, đăng nhập lại; mở hai tab cùng lúc không bị đăng xuất.
- Migration tạo được database từ đầu.
- README có biến mới, cách chạy migration và cách tạo secret.

## Điều kiện trước khi deploy

Milestone này chỉ chạy trên máy local. Trước khi đưa lên server:
- Có HTTPS, vì cookie `Secure` không hoạt động trên HTTP.
- Cấu hình `trust proxy` đúng với proxy thật. Thiếu thì mọi người dùng bị tính chung một IP; tin quá rộng thì kẻ tấn công giả được IP.
- Quyết định có mở đăng ký cho mọi người không.

## Rủi ro, kiểm tra ngay ở task đầu

- **Prisma Migrate trên Node 26:** bản 7.10.1 cảnh báo Node 26 chưa nằm trong danh sách hỗ trợ. Nếu hỏng thì dừng và báo chủ dự án.
- **`@node-rs/argon2`** chưa được chạy thử trên máy này. Phương án thay thế là `argon2`.
- **`@nestjs/swagger`** không cần `class-validator` (peer tùy chọn), nhưng cách mô tả schema từ Zod chưa được thử.
- `prisma migrate dev` tạo rồi xóa một database tạm trên máy chủ PostgreSQL.

## Để người xây tự quyết

Tên file và cách chia service trong `auth`, giao diện chi tiết, câu chữ tiếng Việt, cách điều khiển thời gian trong test, kích thước pool.
