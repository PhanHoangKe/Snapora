# Snapora — Online Photo Booth Studio

> Capture the moment. Keep the feeling.

Snapora biến trình duyệt thành một buồng chụp ảnh: chọn khung và phim, chụp bằng camera
hoặc tải ảnh lên, chỉnh sửa không phá hủy, rồi xuất ảnh ở độ phân giải in.

Có hai cách dùng:

- **Chụp một mình** — toàn bộ xử lý diễn ra trên thiết bị. Không tài khoản, không
  watermark, ảnh không rời khỏi máy.
- **Snapora Together** — tối đa 5 người ở 5 nơi khác nhau vào cùng một phòng, nhìn thấy
  nhau qua WebRTC và chụp đồng bộ trong cùng một khoảnh khắc. Video và ảnh đi trực tiếp
  giữa các máy; máy chủ chỉ chuyển tiếp tín hiệu kết nối.
  - **Ghép khung** — mỗi người một khung, đặt cạnh nhau. Ổn định nhất.
  - **Studio ảo** — tách người khỏi căn phòng của họ (mô hình chạy tại máy) rồi đặt mọi
    người vào cùng một bối cảnh, có bóng đổ. Mọi người được chuẩn hoá theo **chiều cao đầu**
    chứ không theo chiều cao silhouette, nên người ngồi sát webcam không còn bị phóng to gấp
    ba; cả nhóm lấy khung **chặt nhất** trong các thành viên, nên không ai bị bịa thêm cơ thể.
    Mặt nạ tách nền được tinh chỉnh ở đúng độ phân giải ảnh (lọc dẫn theo cạnh thật của tóc)
    và màu phòng cũ ở mép được thay bằng màu người, nên không còn quầng quanh đầu. Lần dùng
    đầu tải thêm khoảng 15 MB; chọn chế độ khung thì không phải tải gì.
  - **Phối sáng** — mỗi người được đo tông riêng rồi kéo về cùng ánh sáng của bối cảnh
    (phơi sáng, cân bằng trắng, tương phản, hướng sáng trên→dưới). Có thanh trượt 0–100 %
    trong phòng; đặt 0 % là giữ nguyên màu từng máy. Đo trên hai người thật ở hai nguồn sáng
    khác nhau: chênh lệch độ sáng giảm 74 %, chênh lệch nhiệt độ màu giảm 35 %. Phép hiệu
    chỉnh có **trần điểm sáng**: không đẩy da tới mức cháy trắng, kể cả khi người đó mặc đồ
    tối trên phông sáng.
  - **Chặn thay vì ghép bừa** — khi dữ liệu nguồn không đủ để dựng ảnh nhóm tự nhiên (chỉ có
    mặt, đầu quá nhỏ, phóng quá 2,5 lần, đỉnh đầu chạm mép), khung ngắm nêu rõ tên người và
    việc cần làm, và **nút chụp bị vô hiệu**. Bốn lý do chặn: `tooTight`, `tooFar`,
    `lowResolution`, `headCut`.
  - **Khung ngắm** — thấy trước tấm ảnh cuối ngay khi còn trong phòng chờ, và sắp lại chỗ
    đứng: mỗi người chỉnh vị trí và cỡ của mình, chủ phòng chỉnh được của mọi người. Mọi
    máy thấy cùng một bố cục vì điều chỉnh đi qua máy chủ.

- **Snapora Motion** — GIF, Boomerang, dải ảnh động, video, bản điện ảnh và khung dọc cho
  mạng xã hội. Dùng chung engine render với ảnh tĩnh; không thêm thư viện mã hoá.
- **PWA** — cài lên màn hình chính; sau lần tải đầu, chụp/chỉnh/xuất ảnh vẫn dùng được khi
  offline. Chụp nhóm cần mạng và báo rõ khi không có.

Giao diện có hai ngôn ngữ: **tiếng Việt (mặc định)** và tiếng Anh.

> **Về "5 người".** Phần mềm đã được kiểm với 5 phiên trình duyệt độc lập trên cùng một
> máy. Chưa kiểm với 5 thiết bị vật lý ở 5 mạng khác nhau — xem
> `docs/QUALITY-REPORT.md` mục 4.3. Nếu bạn triển khai cho người dùng thật trên Internet,
> hãy cấu hình TURN trước.

---

## 1. Yêu cầu hệ thống

| Thành phần | Phiên bản tối thiểu | Ghi chú |
| --- | --- | --- |
| Node.js | 20 LTS | Đã kiểm thử trên 22.23 |
| npm | 10 | |
| Trình duyệt | Chrome / Edge 111+, Firefox 115+, Safari 16.4+ | Xem mục 7 |

Camera chỉ hoạt động trong **secure context**: `https://` hoặc `http://localhost`.
Đây là quy định của trình duyệt, không phải giới hạn của Snapora.

---

## 2. Cài đặt và chạy trên Windows

Mở **PowerShell** hoặc **Command Prompt**:

```powershell
cd D:\Snapora
npm install
npm run dev
```

Mở `http://localhost:5173`.

`npm run dev` khởi động **một** tiến trình Node làm hai việc: phục vụ giao diện qua Vite
( có hot reload) và giữ kênh tín hiệu WebSocket cho phòng chụp nhóm. Không cần chạy thêm
gì khác.

Nếu chỉ muốn xem giao diện mà không cần phòng chụp nhóm:

```powershell
npm run dev:vite
```

Khi đó trang `/together` sẽ báo không kết nối được phòng chụp, còn mọi tính năng chụp
một mình vẫn hoạt động đầy đủ.

### Chạy thử bản production tại máy

```powershell
npm run build
npm run preview
```

`npm run preview` phục vụ thư mục `dist` tại `http://localhost:3000`. Chế độ production
dùng cổng 3000 chứ không phải 5173, vì đó là cổng mà các nền tảng hosting mặc định dò để
biết service đã sống chưa. Chế độ phát triển vẫn giữ 5173.

Đổi cổng hoặc địa chỉ khi cần:

```powershell
npm run preview -- --port 4173 --host 127.0.0.1
```

### Vì sao máy chủ được biên dịch trước khi chạy

`npm run dev`, `npm run preview` và `npm start` đều chạy `build/server/index.js` chứ không
chạy thẳng `server/index.ts`. Lý do: Node chỉ bóc kiểu TypeScript mặc định từ bản 22.18.
Trên 22.13, `node server/index.ts` ném `ERR_UNKNOWN_FILE_EXTENSION` và tiến trình chết ngay
— đúng thứ đã làm hỏng lần triển khai đầu tiên. Biên dịch trước (`tsconfig.server.json`,
xuất ra `build/`) thì không phụ thuộc vào tính năng thử nghiệm nào của Node nữa.

`tsconfig.server.json` cố tình đặt `noCheck: true`: nó chỉ lo *xuất* JavaScript, còn việc
kiểm tra kiểu vẫn do `npm run typecheck` với `tsconfig.json` đầy đủ đảm nhiệm. Tách như vậy
để tránh xung đột kiểu giữa `lib: DOM` (cần cho `shared/protocol.ts`) và kiểu của Vite.

---

## 3. Script

| Lệnh | Tác dụng |
| --- | --- |
| `npm run dev` | Máy chủ phát triển: giao diện + kênh tín hiệu phòng chụp |
| `npm run dev:vite` | Chỉ Vite, không có phòng chụp nhóm |
| `npm run build` | Kiểm tra kiểu TypeScript rồi build vào `dist/` và `build/` |
| `npm run build:client` | Chỉ build giao diện vào `dist/` |
| `npm run build:server` | Chỉ biên dịch máy chủ sang `build/` |
| `npm run preview` | Build máy chủ rồi chạy bản production ở cổng 3000 |
| `npm start` | Chạy bản production đã build sẵn (không build lại) |
| `npm run typecheck` | Chỉ chạy `tsc --noEmit` |
| `npm test` | 231 unit test (Vitest) |
| `npm run test:e2e` | 49 lượt end-to-end bản production trên Chromium (desktop + Pixel 7) |
| `npm run test:e2e:engine` | 14 bài kiểm chứng engine trên máy dev: tách nền ảnh/video người thật, đối chứng cắt nền, thời gian cắt nền, phối sáng một người, nhất quán ánh sáng giữa hai người ở hai nguồn sáng khác nhau, **dựng ảnh nhóm 3 người thật**, **đối chứng chuẩn hoá cũ/mới**, **phối sáng A/B**, GIF và video giải mã thật |
| `npm run test:all` | Chạy unit test + end-to-end production |

Lần đầu chạy e2e cần tải trình duyệt:

```powershell
npx playwright install chromium
```

---

## 4. Triển khai production

Có hai mức triển khai. Chọn theo việc bạn có cần Snapora Together hay không.

### 4a. Chỉ chụp một mình — hosting tĩnh

```powershell
npm run build
```

Upload `dist/` lên bất kỳ static host nào. Ba yêu cầu bắt buộc:

1. **HTTPS** — nếu không, trình duyệt sẽ chặn `getUserMedia` và Snapora chỉ còn chế độ
   tải ảnh lên.
2. **SPA fallback** — mọi đường dẫn không khớp tệp phải trả về `index.html`, nếu không
   việc tải lại trang ở `/studio` sẽ ra 404.
3. **Cache asset có hash** — thư mục `assets/` có thể đặt `Cache-Control: immutable`
   dài hạn; `index.html` nên để `no-cache`.

Ở mức này, `/together` vẫn mở được nhưng báo không kết nối được phòng chụp — trung thực
với việc không có máy chủ nào đang chạy.

### 4b. Có phòng chụp nhóm — một tiến trình Node

```powershell
npm run build
npm start
```

`npm start` chạy `node build/server/index.js --prod`, phục vụ `dist/` và mở kênh tín hiệu
tại `/rtc` trên cùng cổng. Cấu hình bằng cờ hoặc biến môi trường:

| Cờ | Biến môi trường | Mặc định |
| --- | --- | --- |
| `--port` | `PORT` | `3000` ở production, `5173` ở dev |
| `--host` | `HOST` | `0.0.0.0` |

Máy chủ đã đặt sẵn các header bảo mật và CSP, đồng thời giới hạn kích thước mỗi khung
tín hiệu ở 64 KB — đủ cho SDP và ICE, không đủ để lén đẩy ảnh qua đường tín hiệu.

CSP có `'wasm-unsafe-eval'` trong `script-src`. Directive này **chỉ** cho phép biên dịch
WebAssembly (mô hình tách nền của chế độ studio), không mở đường cho `eval` của JavaScript.
Nếu bạn tự đặt CSP ở proxy, đừng bỏ directive này, nếu không studio ảo sẽ không chạy.

### 4c. Chạy trên một nền tảng hosting có proxy

Snapora đang chạy thật trên một nền tảng như vậy, nên hai điều dưới đây đã được kiểm
chứng chứ không phải phỏng đoán:

1. **Cổng phải là 3000.** Nền tảng dò cổng 3000 để biết service đã sống. Nếu `PORT`
   không được bơm vào tiến trình mà máy chủ lại mặc định 5173, bộ kiểm tra báo "không
   phản hồi" trong khi tiến trình vẫn khoẻ mạnh. Đây chính là lỗi đã làm hỏng lần triển
   khai đầu tiên; nay production mặc định 3000.
2. **WebSocket đi qua proxy cần phiên của proxy.** Lần mở `/rtc` không kèm cookie phiên
   bị proxy trả 403 trước khi tới được máy chủ. Trình duyệt tự gửi cookie đó sau khi mở
   link chia sẻ một lần, nên không cần làm gì thêm — nhưng nếu bạn thử bằng `curl` hay
   `wscat` thì phải tự mang cookie, đừng kết luận là kênh tín hiệu hỏng.

Đã kiểm chứng trên bản chạy thật: trang chủ, `/booth`, `/studio`, `/together`, `/memories`
đều trả 200 và render đủ; mô hình tách nền tải được; một phòng được tạo qua `wss://…/rtc`
với `welcome` trả về và vòng `ping`/`pong` 63 ms; chụp đủ 4 khung bằng camera và mở được
studio với dải ảnh đã chụp.

### Cấu hình TURN (khi triển khai trên Internet)

STUN công khai đủ cho phần lớn mạng nhà. Hai máy sau NAT đối xứng — 4G doanh nghiệp, nhiều
mạng công ty — chỉ nối được qua TURN. Thêm TURN mà **không cần build lại**:

```powershell
$env:TURN_URL = "turn:turn.example.com:3478,turns:turn.example.com:5349"
$env:TURN_USERNAME = "snapora"
$env:TURN_CREDENTIAL = "…"
npm start
```

Ứng dụng hỏi máy chủ qua `/rtc-config` mỗi lần tải trang, nên chỉ cần đổi biến môi trường và
khởi động lại. Danh sách mặc định (không có TURN) chỉ gồm STUN của Google.

**Chưa kiểm chứng:** cấu hình này chưa được thử với một TURN server thật. Xem
`docs/QUALITY-REPORT.md` mục 7.

### Tài nguyên chế độ studio

Chế độ studio ảo cần hai tệp trong `public/mediapipe/`:

| Tệp | Dung lượng | Vai trò |
| --- | --- | --- |
| `wasm/vision_wasm_internal.{js,wasm}` | ~15 MB | Bộ chạy MediaPipe |
| `models/selfie_segmenter.tflite` | 250 kB | Mô hình tách người |

Chúng đã có trong repo. Nếu bạn thay bằng bản mới, lấy từ gói `@mediapipe/tasks-vision`
(`node_modules/@mediapipe/tasks-vision/wasm/`) và kho mô hình của MediaPipe. Phải tự phục vụ
— ứng dụng không gọi CDN nào.

### Ví dụ cấu hình static host

**Netlify** — tạo `netlify.toml`:

```toml
[build]
  command = "npm run build"
  publish = "dist"

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200
```

**Nginx** (phục vụ tĩnh):

```nginx
server {
  listen 443 ssl;
  root /var/www/snapora/dist;

  location /assets/ {
    add_header Cache-Control "public, max-age=31536000, immutable";
  }

  location / {
    try_files $uri $uri/ /index.html;
    add_header Cache-Control "no-cache";
  }
}
```

Nếu dùng Nginx làm proxy cho tiến trình Node (cần Together), thêm:

```nginx
location /rtc {
  proxy_pass http://127.0.0.1:5173;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_read_timeout 3600s;
}
```

---

## 5. Cấu trúc dự án

```
D:\Snapora
├─ src/
│  ├─ core/                  Toàn bộ logic thuần, không import React
│  │  ├─ color/              Pipeline màu: preset, biên dịch LUT, áp điểm ảnh
│  │  ├─ templates/          Thư viện khung dưới dạng dữ liệu
│  │  ├─ render/             Renderer canvas, chữ, hoa văn, sticker, cache
│  │  ├─ document/           Mô hình tài liệu + phép biến đổi thuần
│  │  ├─ capture/            Camera, âm thanh màn trập, máy trạng thái phiên chụp
│  │  ├─ export/             Mã hóa, đặt DPI, chia sẻ, tải xuống
│  │  ├─ together/           Phòng chụp nhóm: tín hiệu, WebRTC, truyền khung, ghép ảnh,
│  │  │                      tinh chỉnh mặt nạ (matting) và phối sáng (harmonize)
│  │  └─ storage/            IndexedDB và repository
│  ├─ i18n/                  Từ điển vi/en, bộ dịch có kiểu, định dạng theo ngôn ngữ
│  ├─ state/                 Store + React context
│  ├─ ui/                    Thành phần giao diện dùng chung
│  ├─ pages/                 Landing, Booth, Studio, Together, Memories
│  ├─ demo/                  Ảnh và document minh họa
│  └─ styles/theme.css       Design token + Tailwind
├─ shared/protocol.ts        Giao thức phòng chụp, dùng chung client và server
├─ server/                   Máy chủ Node: tĩnh + Vite + WebSocket signalling
├─ e2e/                      Kiểm thử Playwright
├─ public/demo/              Ảnh minh họa (tài sản gốc của dự án)
└─ docs/                     Kiến trúc, design system, báo cáo chất lượng
```

Quy tắc phụ thuộc: `core` không được import từ `ui`, `pages` hay `state`. Chiều ngược lại
thì được. Nhờ vậy toàn bộ engine kiểm thử được trong Node mà không cần DOM.

`shared/protocol.ts` cố tình **không import gì** — nhờ vậy `server/` chạy trực tiếp bằng
Node mà không cần bước build, và client không kéo theo mã phía máy chủ.

---

## 6. Ngôn ngữ

Hai ngôn ngữ, không hơn: **tiếng Việt** (mặc định) và **tiếng Anh**.

- Ngôn ngữ mặc định là tiếng Việt và **không** suy ra từ ngôn ngữ trình duyệt. Người dùng
  chọn bằng nút VI/EN ở góc phải header; lựa chọn được ghi nhớ trong `localStorage`.
- Đổi ngôn ngữ không tải lại trang và không làm mất camera, phiên chụp hay lịch sử undo.
- Mọi chuỗi nằm trong `src/i18n/locales/`. Thiếu một khoá tiếng Anh là **lỗi biên dịch**
  TypeScript, không phải lỗi lúc chạy.
- Ngày, số, phần trăm và kích thước tệp định dạng theo ngôn ngữ đang chọn
  (`vi-VN` dùng `1.234,5`; `en-GB` dùng `1,234.5`).

---

## 7. Trình duyệt

| Tính năng | Chrome/Edge | Firefox | Safari |
| --- | --- | --- | --- |
| Camera, chụp ảnh | Có | Có | Có (iOS 14.3+) |
| Bộ lọc màu, xuất ảnh | Có | Có | Có |
| Phòng chụp nhóm (WebRTC) | Có | Có | Có (15.4+) |
| Web Share API | Có (desktop hạn chế) | Không | Có |
| Xuất WebP | Có | Có | Có (16+) |
| Lưu trữ IndexedDB | Có | Có | Có (chế độ riêng tư: bộ nhớ tạm) |
| Cài PWA / chạy offline | Đã kiểm trong Chromium | Chưa kiểm | Chưa kiểm |
| Motion GIF | Đã giải mã bằng ImageDecoder trong Chromium | Chưa kiểm | Chưa kiểm |
| Motion video | WebM đã mã hoá và phát lại trong Chromium; MP4 tuỳ codec | Chưa kiểm | Chưa kiểm |

Bảng "Có" ở các dòng cũ là khả năng API, **không phải kết quả kiểm định** — ba dòng cuối
nói rõ engine nào đã được chạy thật. Snapora tự phát hiện codec và ẩn/hiện lựa chọn tương
ứng, không có nút giả. Chi tiết: [`docs/QUALITY-REPORT.md`](docs/QUALITY-REPORT.md).

---

## 8. Tài liệu

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — kiến trúc, luồng nghiệp vụ, quyết định kỹ thuật
- [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md) — nhận diện, token, thành phần, quy tắc tiếp cận
- [`docs/QUALITY-REPORT.md`](docs/QUALITY-REPORT.md) — kết quả kiểm định và giới hạn thực tế

---

## 9. Giấy phép tài sản

- Ảnh trong `public/demo/` do dự án tạo ra bằng mô hình sinh ảnh, dùng làm nội dung minh họa.
- Font: Fraunces (tiêu đề), Inter (nội dung), Roboto Mono (nhãn kỹ thuật) — đều là font mã
  nguồn mở (SIL OFL), nhúng qua `@fontsource`.
- Icon: bộ SVG vẽ tay trong `src/ui/icons.tsx`, cộng hai PNG PWA do dự án vẽ bằng code.
- Hoa văn, sticker, âm thanh màn trập, toàn bộ ảnh ghép nhóm: sinh bằng code, không dùng
  tài sản bên ngoài.
- **Tài liệu kiểm định trong `e2e/fixtures/`** (không đưa vào bản build, chỉ dùng để thử
  tách nền và dựng ảnh nhóm): `person-straw-hat-cc0.jpg` — Artem Beliaikin, CC0 1.0,
  https://www.flickr.com/photos/157635012@N07/44644919695 ; `person-interview-public-domain.webm`
  — "Interview with Carrie Brockwell – 2023", Stephen Baker/DVIDS, public domain,
  https://commons.wikimedia.org/wiki/File:Interview_with_Carrie_Brockwell_-_2023.webm ;
  `person-street-cc0.jpg` — Clem Onojeghuo, CC0 1.0, Wikimedia Commons ;
  `person-coffee-cc0.jpg` — AO yokoao, CC0 1.0, Wikimedia Commons ;
  `person-seated-cc0.jpg` — Brooke Cagle, CC0 1.0, Wikimedia Commons.

  Ba ảnh cuối là bộ ba dùng cho bài dựng ảnh nhóm thật (`e2e-dev/group-compose.spec.ts`).
  Chúng được chọn vì khác nhau đúng ở những thứ làm ảnh nhóm sai: **khung hình** (bán thân
  0,72 · bán thân 0,58 · cận 0,23), ánh sáng (nắng lạnh ngoài trời · nắng ấm chiều ngang ·
  phông phẳng trong nhà), tóc (mũ phớt · tóc ngắn · dreadlock), và góc máy. Kết quả đo và
  ảnh dựng được ghi ở `docs/QUALITY-REPORT.md` mục 4.11.
