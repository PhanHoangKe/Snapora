# Kiến trúc hệ thống — Snapora

Tài liệu này mô tả cách Snapora được tổ chức và lý do đằng sau các lựa chọn chính.
Nó phải khớp với mã nguồn thực tế; khi mã thay đổi, tài liệu này thay đổi theo.

---

## 1. Nguyên tắc

1. **Một nguồn dữ liệu chuẩn.** `SnaporaDocument` là trạng thái duy nhất của một thiết kế.
   Preview, autosave và export đều đọc từ đó. Không có bản sao trạng thái nào khác.
2. **Một đường render.** `paintDocument()` là hàm duy nhất vẽ bố cục. Preview gọi nó với
   canvas nhỏ, export gọi nó với canvas lớn. Không có nhánh code riêng cho từng đích.
3. **Core không biết React.** Toàn bộ `src/core` là TypeScript thuần, kiểm thử được trong
   Node. UI chỉ là lớp mỏng gọi vào core.
4. **Local-first.** Không tài khoản, không upload. Ảnh nằm trong IndexedDB của trình
   duyệt. Toàn bộ studio chạy không cần máy chủ; chỉ phòng chụp nhóm cần một tiến trình
   Node làm nhiệm vụ tín hiệu — và nó không thấy nội dung nào.
5. **Không có nút giả.** Mỗi tính năng hiển thị trên giao diện đều chạy thật, hoặc không
   được hiển thị.

---

## 2. Bản đồ module

```
                    ┌───────────────────────────────┐
                    │           pages/              │
                    │  Landing · Booth · Studio ·   │
                    │  Memories                     │
                    └───────────────┬───────────────┘
                                    │ đọc/ghi qua store
                    ┌───────────────▼───────────────┐
                    │           state/              │
                    │  StudioStore (doc + history)  │
                    └───────────────┬───────────────┘
                                    │ gọi hàm thuần
      ┌─────────────────────────────┼─────────────────────────────┐
      │                             │                             │
┌─────▼─────┐                 ┌─────▼─────┐                 ┌─────▼─────┐
│ document/ │                 │  render/  │                 │  export/  │
│  phép     │                 │ renderer  │                 │  encode   │
│  biến đổi │                 │ text      │                 │  DPI      │
│  thuần    │                 │ patterns  │                 │  share    │
└─────┬─────┘                 └─────┬─────┘                 └─────┬─────┘
      │                             │                             │
      │                       ┌─────▼─────┐                       │
      │                       │  color/   │                       │
      │                       │ pipeline  │                       │
      │                       │ presets   │                       │
      │                       └───────────┘                       │
      │                                                           │
┌─────▼─────┐   ┌─────────────┐   ┌─────────────┐   ┌─────────────┐
│ templates/│   │  capture/   │   │  storage/   │   │  motion/    │
│  dữ liệu  │   │ camera      │   │  db         │   │ GIF · frame │
│  khung    │   │ session     │   │  repository │   │ video · tpl │
│           │   │ shutter     │   │             │   │             │
└───────────┘   └─────────────┘   └─────────────┘   └─────────────┘

                    ┌───────────────────────────────┐
                    │  core/pwa + public/sw.js      │
                    │  trạng thái cài/offline/cập   │
                    │  nhật; cache shell, không cache│
                    │  ảnh cá nhân hay token phòng   │
                    └───────────────────────────────┘

                    ┌───────────────────────────────┐
                    │  core/together (phòng nhóm)   │
                    │  signalClient → PeerSession   │
                    │  transfer → composition       │
                    │  segmentation → mask → studio │
                    │  recovery ← frames của các lần│
                    │  studio → preview (khung ngắm)│
                    │  digest/verification          │
                    └───────────────┬───────────────┘
                                    │ WebSocket / DataChannel
                    ┌───────────────▼───────────────┐
                    │  server/  (Node, tuỳ chọn)    │
                    │  tĩnh · Vite · /rtc signaling │
                    └───────────────────────────────┘

                    ┌───────────────────────────────┐
                    │  i18n/  từ điển + bộ dịch     │
                    │  dùng bởi cả core và ui       │
                    └───────────────────────────────┘
```

### Trách nhiệm từng module

| Module | Trách nhiệm | Không làm gì |
| --- | --- | --- |
| `core/templates` | Định nghĩa khung dưới dạng dữ liệu (layer, slot, toạ độ) | Không vẽ, không giữ trạng thái |
| `core/color` | Preset phim, biên dịch LUT, áp lên `ImageData` | Không biết canvas hay DOM |
| `core/render` | Vẽ document lên canvas; cache ảnh đã lọc; đo và ngắt dòng chữ | Không quyết định nội dung |
| `core/document` | Tạo và biến đổi document bằng hàm thuần | Không lưu trữ, không side effect |
| `core/capture` | Vòng đời camera, âm thanh, máy trạng thái phiên chụp | Không vẽ, không lưu |
| `core/storage` | IndexedDB, repository phiên và ảnh | Không biết UI |
| `core/export` | Mã hóa ảnh tĩnh, DPI, tên tệp, chia sẻ | Không tự quyết định kích thước |
| `core/motion` | Sinh khung động từ document, mã hoá GIF bằng LZW tự viết, video bằng `MediaRecorder` | Không dựng engine render riêng, không ghi âm |
| `core/pwa` | Trạng thái online/offline, kiểu lưu trữ, xin quyền persistent, luồng cập nhật có xác nhận | Không cache ảnh/token/dữ liệu phòng |
| `core/together` | Phòng chụp nhóm: tín hiệu, lưới WebRTC, truyền khung, tách nền, phục hồi khung, ghép ảnh, khung ngắm, đối chiếu ngữ nghĩa | Không giữ trạng thái React |
| `i18n` | Từ điển hai ngôn ngữ, bộ dịch có kiểu, định dạng theo ngôn ngữ | Không chứa chuỗi rời rạc |
| `state` | Giữ document hiện tại, lịch sử undo, Object URL của ảnh | Không chứa logic render |
| `ui` | Thành phần trình bày, không chứa nghiệp vụ | Không gọi IndexedDB trực tiếp |
| `pages` | Ghép module thành luồng hoàn chỉnh | Không tự vẽ canvas thay renderer |

---

## 3. Mô hình dữ liệu

```ts
SnaporaDocument {
  id, schemaVersion, templateId, filterId,
  slots: SlotContent[],     // mỗi khung: photoId + transform + adjustment
  overlays: Overlay[],      // text và sticker người dùng thêm
  caption, createdAt, updatedAt
}
```

Ba điểm quan trọng:

- **Ảnh không nằm trong document.** Document chỉ giữ `photoId`. Blob nằm ở store `photos`
  trong IndexedDB. Nhờ vậy document là JSON nhỏ, ghi lại mỗi lần autosave không tốn kém,
  và undo/redo chỉ cần giữ ảnh chụp của JSON.
- **Chỉnh sửa là dữ liệu, không phải pixel.** `PhotoTransform` và `PhotoAdjustment` mô tả
  ý định; renderer áp chúng lúc vẽ. Ảnh gốc không bao giờ bị sửa.
- **`schemaVersion` + `normalizeDocument()`.** Dữ liệu đọc từ storage luôn đi qua hàm chuẩn
  hóa: vá số khung theo template hiện tại, loại overlay hỏng, thay filter không tồn tại.
  Dữ liệu cũ hoặc bị sửa tay không làm sập ứng dụng.

### Phép biến đổi là hàm thuần

`setSlotPhoto`, `setTemplate`, `addOverlay`… nhận document và trả document mới, không sửa
tham số. Hệ quả trực tiếp: undo/redo chỉ là ngăn xếp các ảnh chụp, và toàn bộ hành vi
kiểm thử được mà không cần DOM.

---

## 4. Đường render duy nhất

```
doc + template + ảnh gốc
        │
        ├─► compileFilter(preset, adjustment)   → LUT 256 mục × 3 kênh
        │
        ├─► FilterCache.resolve(photoId, …)     → bitmap đã lọc (một lần cho mỗi tổ hợp)
        │
        └─► paintDocument(canvas, doc, template, …)
                 │  nền → layer (slot/text/rect/line/ellipse/sprocket/pattern) → overlay
                 └─► canvas
```

`CanvasStage` (preview) và `renderToCanvas` (export) gọi **cùng** `paintDocument`.
Khác biệt duy nhất là kích thước canvas; tỉ lệ được suy ra từ `canvas.width / template.width`
nên mọi toạ độ, cỡ chữ và độ dày nét đều nhất quán.

Đây là lý do ảnh xem trước và ảnh xuất không thể lệch bố cục.

### Cache ảnh đã lọc

`FilterCache` giữ bitmap sau khi áp bộ lọc, khoá theo `photoId | filterKey | maxEdge`.

- Màn hình chỉnh sửa và export dùng `maxEdge` mặc định (≈ độ phân giải gốc) ⇒ **cùng một
  bitmap**, nên màu và hạt giống nhau tuyệt đối.
- Thumbnail trong thư viện truyền `maxEdge` nhỏ để tiết kiệm bộ nhớ. Phép toán màu vẫn là
  cùng một LUT; chỉ mật độ hạt là khác theo độ phân giải — hành vi có chủ đích, giống như
  scan phim ở độ phân giải cao hơn cho hạt mịn hơn.

Cache là LRU có giới hạn; canvas bị loại được đặt `width = height = 0` để giải phóng bộ nhớ.

---

## 5. Pipeline màu

Mỗi preset là **dữ liệu**, không phải code:

```ts
FilmPreset {
  exposure, contrast, saturation, temperature, tint,
  curve: { shadows, mids, highlights },
  lift[3], gain[3], fade, grain, vignette,
  shadowTint, highlightTint
}
```

`compileFilter()` gộp preset với điều chỉnh của người dùng rồi biên dịch thành:

- **3 LUT 256 mục** (R, G, B) chứa: phơi sáng → tương phản → đường cong tông → fade →
  lift/gain → nhiệt độ màu. Mọi phép biến đổi tuyến tính theo kênh đều nằm trong LUT nên
  chi phí mỗi điểm ảnh chỉ còn vài phép tra bảng.
- **Tham số theo điểm ảnh**: độ bão hòa, split toning vùng tối/sáng, nhiễu hạt, tối góc.

Đường cong tông dùng nội suy đơn điệu bậc ba (Fritsch–Carlson) để không tạo vòng xoáy tông
và không gây banding — nội suy tuyến tính sẽ lộ vệt trên gradient trời.

Nhiễu hạt sinh từ hash 2 chiều tất định, không dùng `Math.random()`, nên hai lần render
cùng tham số cho ra cùng kết quả.

---

## 6. Template engine

Template là dữ liệu có cấu trúc, không có logic riêng cho từng mẫu:

```ts
Template {
  id, name, category, description,
  width, height, background,
  printSize: { widthIn, heightIn } | null,
  layers: Layer[]
}
```

`Layer` là union: `slot | text | rect | line | ellipse | sprocket | pattern`, vẽ theo đúng
thứ tự trong mảng. Slot layer mang `index` trỏ vào `document.slots`, nên số khung suy ra từ
dữ liệu chứ không khai báo trùng lặp.

`printSize` là cơ sở duy nhất để tính DPI. Template không khai báo kích thước in
(`printSize: null`) sẽ không hiển thị DPI — không suy đoán.

Thêm khung mới = thêm một object vào `definitions/`, không sửa renderer.

---

## 7. Phiên chụp

`BoothSession` sở hữu **toàn bộ** timer của booth. UI không gọi `setTimeout`/`setInterval`
cho việc đếm ngược hay chụp liên tiếp. Nhờ vậy không thể có hai đếm ngược song song.

```
idle ──start──► countdown ──hết giờ──► capturing ──xong──► between ──► countdown…
                    │                      │                  │
                    └──── cancel ──────────┴──────────────────┴──► idle
                                                          hết khung ──► done
```

Cơ chế chống race condition:

- `runId` tăng mỗi lần bắt đầu/huỷ. Callback của timer cũ so sánh `runId` và tự bỏ qua.
- Cờ `capturing` chặn lần chụp chồng khi lần trước chưa xong.
- `dispose()` xoá timer và chặn mọi phát tín hiệu sau đó.

`CameraController` quản lý vòng đời `MediaStream`: mỗi lần `start()` dừng stream cũ trước,
mỗi track có listener `ended`/`mute`, và `dispose()` dừng toàn bộ track. Camera chỉ được
yêu cầu sau một hành động chủ động của người dùng.

---

## 8. Lưu trữ

IndexedDB, hai object store:

| Store | Khoá | Nội dung |
| --- | --- | --- |
| `sessions` | `id` | `{ id, meta, doc }` — document JSON + metadata |
| `photos` | `id` | `PhotoAsset` — blob ảnh + kích thước + index khung |

`photos` có index `sessionId` để nạp ảnh của một phiên.

Nếu IndexedDB không khả dụng (chế độ riêng tư, chính sách doanh nghiệp), `getBackend()`
tự chuyển sang backend bộ nhớ. Ứng dụng vẫn dùng được trong phiên hiện tại, chỉ mất dữ
liệu khi tải lại — và UI không cần biết điều đó.

Autosave: mọi thay đổi document được debounce 900 ms, ghi kèm thumbnail 340 px. Phiên
rỗng (chưa có ảnh) không được lưu.

---

## 9. Xuất ảnh

```
renderToCanvas(doc, template, width)
      └─► encodeCanvas(canvas, format, quality)
              └─► applyJpegDensity(blob, dpi)   // chỉ với JPEG
                      └─► downloadBlob / shareBlob
```

- PNG/JPEG luôn khả dụng; WebP được dò bằng cách thử mã hóa thật, không dựa vào chuỗi
  user-agent. Nếu trình duyệt trả về sai MIME, lựa chọn bị vô hiệu hóa.
- JPEG được ghi lại trường density trong header JFIF. `canvas.toBlob` luôn ghi 72 DPI, nên
  nếu không sửa, hộp thoại in sẽ mặc định sai khổ giấy. Đây là thao tác trên metadata,
  không thay đổi pixel.
- Canvas tạm được giải phóng (`width = 0`) ngay sau khi mã hóa.

---

## 10. Vòng đời tài nguyên

| Tài nguyên | Cấp phát | Giải phóng |
| --- | --- | --- |
| `MediaStream` | `CameraController.start()` | `stop()` / `dispose()` khi rời trang |
| Object URL ảnh | `StudioStore.addEntry()` | `releasePhoto()` / `clearPhotos()` |
| Canvas tạm (chụp) | `CameraController.capture()` | đặt kích thước 0 ngay sau `toBlob` |
| Canvas export | `renderToCanvas()` | đặt kích thước 0 sau khi mã hóa |
| Bitmap đã lọc | `FilterCache` | LRU, canvas bị loại đặt kích thước 0 |
| Timer phiên chụp | `BoothSession` | `cancel()` / `dispose()` |
| AudioContext | lần tương tác đầu | `releaseAudio()` |

Tab bị ẩn: video được `pause()`; hiện lại thì `play()` nếu camera còn hoạt động.

---

## 11. Quyết định kỹ thuật

**Canvas 2D thay vì WebGL cho bộ lọc.** Với ảnh chụp tĩnh, xử lý một lần rồi cache cho
kết quả giống hệt nhau ở mọi độ phân giải, code dễ đọc và kiểm thử trong Node. WebGL chỉ
thắng khi cần lọc luồng video 60 fps — Snapora không làm vậy với ảnh kết quả.

**LUT thay vì shader.** Ba bảng 256 mục thay cho hàng trăm phép tính mỗi điểm ảnh; đây là
lý do preview vẫn mượt dù chạy trên CPU.

**Lọc ở độ phân giải ảnh gốc, không phải ở kích thước khung.** Cho phép đổi template và
reframe mà không phải lọc lại, đồng thời giữ preview và export dùng chung một bitmap.

**Không dùng state library.** Store tự viết khoảng 200 dòng, dùng `useSyncExternalStore`.
Ít khái niệm hơn, và quan trọng là lịch sử undo nằm ngay cạnh document nên không thể lệch.

**Backend tối thiểu, và chỉ khi thật cần.** Studio chạy hoàn toàn không máy chủ. Phòng
chụp nhóm cần một nơi để trao đổi SDP/ICE — không có cách nào khác để hai trình duyệt tìm
thấy nhau. Tiến trình Node trong `server/` chỉ làm đúng việc đó: giữ danh sách phòng, phát
tín hiệu, và đóng phòng hết hạn. Nó không nhận video, không nhận ảnh, không ghi log nội
dung, và giới hạn `maxPayload` 64 KB bảo đảm điều đó bằng cấu hình chứ không bằng lời hứa.
Các tính năng cần máy chủ lớn hơn (Events, chia sẻ có thời hạn) vẫn được liệt kê là chưa
triển khai thay vì giả lập.

**Không dùng thư viện ảnh.** Việc crop, cover-fit, bo góc, ngắt dòng, vẽ sticker đều viết
tay — tổng cộng dưới 600 dòng, và kiểm soát được chính xác hành vi trên canvas.

---

## 12. Luồng nghiệp vụ

### 12.1 Chụp ảnh

```
Landing → Booth
  ├─ chọn khung (từ thư viện hoặc mặc định)
  ├─ bấm Start camera → CameraController.start() → getUserMedia
  ├─ chọn timer / chế độ tự động
  ├─ shutter → BoothSession.startSequential(khung trống đầu tiên)
  │     mỗi ảnh: capture() → addPhoto() → setSlotPhoto()
  ├─ chụp lại một khung: BoothSession.startSingle(index)
  └─ đủ ảnh → Continue to studio
```

Ảnh được ghi vào document ngay khi chụp xong, nên rời trang giữa chừng không mất ảnh đã có.

### 12.2 Chỉnh sửa

```
Studio
  ├─ Frame   → đổi template (giữ ảnh theo thứ tự)
  ├─ Film    → đổi preset cho toàn bố cục
  ├─ Edit    → chọn khung → reframe (zoom/dịch/xoay/lật) + grade riêng
  ├─ Layers  → caption, thêm text/sticker, sắp lớp
  └─ Ctrl/Cmd+Z hoàn tác, Shift+Z làm lại
```

Mỗi thay đổi đi qua `StudioStore.update()`, hàm này ghi lịch sử (có gộp thao tác kéo
slider trong 500 ms) và hẹn autosave.

### 12.3 Xuất ảnh

```
Export → chọn định dạng, kích thước
  ├─ hiển thị pixel thật + kích thước in + DPI thật
  ├─ Download → renderToCanvas → encode → ghi DPI → tải xuống
  └─ Share    → Web Share API, không hỗ trợ thì tải xuống
```

### 12.4 Quay lại sau

```
Memories → danh sách phiên (thumbnail, template, số ảnh, ngày)
  ├─ mở   → loadSession → store.replace(doc) → hydrate ảnh → Studio
  ├─ xoá  → xoá document + toàn bộ ảnh của phiên
  └─ xoá hết → clearAllData
```

---

## 13. Đa ngôn ngữ

Hai ngôn ngữ, không hơn: `vi` (mặc định) và `en`. Mục tiêu là **không thể quên dịch** —
chứ không chỉ là "có chỗ để dịch".

```
src/i18n/
├─ locales/vi.ts     từ điển gốc, định nghĩa luôn kiểu MessageKey
├─ locales/en.ts     export const en: Messages  → thiếu khoá = lỗi biên dịch
├─ core.ts           translate(), plural, định dạng số/ngày (không import React)
├─ display.ts        bảng tĩnh id dữ liệu (khung, phim, danh mục) → khoá dịch
├─ I18nProvider.tsx  provider, localStorage, <html lang>, thẻ meta
└─ i18n.test.ts      kiểm tra đầy đủ, thừa, thiếu tham số, khoá mồ côi
```

**Kiểu suy ra từ dữ liệu, không khai báo tay.** `MessageKey = keyof typeof vi`; `en` được
gán kiểu `Messages`. Thêm một khoá tiếng Việt mà quên tiếng Anh thì `tsc` báo lỗi ngay —
không cần chờ đến lúc chạy.

**Không có chuỗi nào sống ngoài từ điển.** Ngay cả tầng lõi cũng không ném ra câu tiếng
Anh: `AppError` mang một `MessageKey`, UI quyết định hiển thị bằng ngôn ngữ nào. Nhờ vậy
thông báo lỗi từ camera, bộ lọc, bộ render, bộ xuất ảnh đều đổi ngôn ngữ theo.

**Chữ vẽ vào ảnh cũng phải dịch.** `RenderOptions.locale` được truyền vào `paintDocument`,
nên các binding `date`, `filterName`, `slotCount` in trên khung ảnh dùng đúng ngôn ngữ
đang chọn — preview và export như nhau.

**Mặc định là tiếng Việt, không suy ra từ trình duyệt.** `readStoredLocale()` chỉ đọc
`localStorage`; không có `navigator.language`. Lựa chọn được ghi nhớ; đổi ngôn ngữ chỉ đổi
state của provider nên không component nào bị remount — camera, phiên chụp và lịch sử undo
giữ nguyên.

**Định dạng theo ngôn ngữ, không theo máy.** `Intl.NumberFormat`/`DateTimeFormat` với
`vi-VN` và `en-GB` cố định, nên ảnh xuất ra giống nhau trên mọi thiết bị.

**Kiểm thử canh giữ.** `i18n.test.ts` đối chiếu hai từ điển (đầy đủ, không thừa, cùng bộ
tham số `{...}`, không rỗng, đủ cặp `.one`/`.other`) và **quét toàn bộ `src/` để tìm khoá
không còn được dùng**. Khoá chết là lỗi, không phải chuyện nhỏ.

---

## 14. Snapora Together

### 14.1 Vì sao cần máy chủ, và máy chủ làm gì

Hai trình duyệt không thể tự tìm thấy nhau. Cần một nơi trao đổi SDP và ICE — đó là toàn
bộ trách nhiệm của `server/`.

```
Trình duyệt A ──WebSocket──► server/ (rooms) ◄──WebSocket── Trình duyệt B
      │                                                          │
      └──────────── WebRTC: video + DataChannel ─────────────────┘
                    (máy chủ không đi qua đường này)
```

`shared/protocol.ts` không import gì: server chạy trực tiếp bằng Node (không cần build),
client không kéo theo mã máy chủ, và cả hai chia sẻ đúng một định nghĩa tin nhắn.

**Quyền riêng tư đi trước đồng bộ.** Mỗi người phải bật riêng "Share my frame" (`consent`);
trạng thái này đi qua WebSocket và lại tắt khi người đó tắt camera hoặc rời phòng. Nút chụp
chỉ bật khi mọi người vừa `ready` vừa `camera` vừa `consent`. Máy chủ chỉ giữ một boolean,
không thấy nội dung khung.

### 14.2 Đồng bộ thời điểm chụp

Đây là phần khó nhất. Mỗi máy có đồng hồ riêng; "chụp lúc 12:00:03" không có nghĩa nếu
hai máy lệch nhau ba giây.

```
1. Client ping mỗi 5 s, mang theo t0 (giờ máy mình).
2. Server trả pong kèm serverTime.
3. rtt = now − t0 ; offset = serverTime − (t0 + rtt/2)
4. Chỉ mẫu có RTT nhỏ nhất trong cửa sổ gần đây được dùng — mẫu RTT cao có sai số lớn.
```

Chủ phòng phát `capture { targetAt, shot, total, filter }` với `targetAt` tính theo **giờ
máy chủ**. Mỗi máy tự quy đổi về giờ của mình bằng `serverNow()` rồi hẹn giờ chụp. Không
ai chờ ai, nên độ trễ mạng của từng người không làm lệch pha.

### 14.3 Lưới WebRTC

Tối đa 5 người ⇒ lưới đầy đủ (mỗi cặp một kết nối) là lựa chọn đúng: không có máy chủ nào
phải chuyển tiếp video, và mất một người không làm sập cả phòng.

Hai quyết định quan trọng:

- **Không bao giờ đàm phán lại.** Mỗi kết nối tạo sẵn một transceiver video hai chiều; khi
  người dùng bật/tắt/đổi camera, chỉ gọi `sender.replaceTrack()`. Không có offer/answer
  thứ hai ⇒ không có tranh chấp (glare) và không có khoảng lặng hình ảnh.
- **Vai trò khởi tạo do id quyết định**, không do thứ tự vào phòng: bên có id nhỏ hơn gửi
  offer. Hai bên luôn thống nhất, kể cả khi cùng vào một lúc.

### 14.4 Truyền khung hình

Video không đủ nét để in. Khi tới giờ chụp, mỗi máy chụp **một khung tĩnh ở độ phân giải
cao** rồi gửi cho những người còn lại qua DataChannel.

DataChannel không nhận gói lớn tuỳ ý, nên mỗi ảnh JPEG được cắt thành mảnh 12 KB, mỗi mảnh
mang tiêu đề nhị phân 9 byte (`magic | transferId | index | total`). Kênh ordered bảo đảm
thứ tự; bộ nhận lắp lại theo chỉ số nên vẫn đúng nếu có mảnh tới lệch. Gửi có
backpressure: khi `bufferedAmount` vượt ngưỡng thì chờ `bufferedamountlow`.

### 14.5 Ghép ảnh — hai chế độ

Có hai cách ghép, cùng đọc từ một bộ khung đã thu:

**Chế độ khung (`panels`)** — mặc định, ổn định nhất. Năm khung webcam đặt cạnh nhau vẫn là
năm ô video, nên bốn bước sau biến chúng thành một tấm ảnh nhóm:

1. **Cắt khung theo một quy tắc duy nhất** — neo ở 42% chiều cao, nên mọi người có cùng tỉ
   lệ đầu–thân.
2. **Cân bằng sáng từng khung.** Đo độ sáng và màu trung bình trên một mẫu 24×24, kéo về
   một đích chung (`target = 0.52`), bù màu 65% (bù hết sẽ xoá mất sắc thái ánh sáng của
   từng phòng). Hệ số bị chặn hai đầu để không cháy vùng sáng.
3. **Mặt nạ mềm.** Mép tấm mờ dần theo hình vòm/chữ nhật/bầu dục, chân tan vào vùng sáng —
   không có đường viền cứng của khung hình chữ nhật.
4. **Pha màu nền vào rìa, rồi áp một bộ phim duy nhất** lên toàn bộ tấm ảnh.

Bố cục là **dữ liệu** (`layout.ts`): một bảng tham số (tỉ lệ tấm, độ chồng lấn, độ cong, độ
nghiêng) và một hàm hình học duy nhất sinh vị trí cho 2–5 người. Thêm bố cục mới = thêm một
dòng dữ liệu.

**Chế độ studio (`studio`)** — xem 14.9.

### 14.6 Ai ghép ảnh, và vì sao các máy ra cùng một tấm

**Mỗi máy tự ghép**, không có máy nào tổng hợp hộ. Không gửi tấm ảnh cuối đi lần nữa, không
có máy nào là điểm chết, và mỗi người có tệp độ phân giải đầy đủ ngay trên máy mình.

Điều này chỉ đúng nếu phép ghép **tất định**. Bốn bất biến giữ cho nó tất định:

| Bất biến | Nếu vi phạm thì sao | Cách bảo đảm |
| --- | --- | --- |
| Thứ tự chỗ ngồi | Người A vào ô của người B trên máy khác | Máy chủ cấp `seq` tăng dần; mọi máy sắp theo `seq`, không theo thứ tự tin nhắn hay `joinedAt` |
| Số chỗ trong ảnh | Thiếu một khung làm cả nhóm xích lại, mỗi máy một bố cục | `arrangeSlots` luôn tạo đúng `order.length` chỗ; chỗ thiếu là `null` và được vẽ trống, không bị bỏ đi |
| Ngày in trên ảnh | Hai máy in hai ngày khác nhau, hoặc lệch nhau đúng lúc nửa đêm | Chủ phòng chốt `capturedAt` **một lần** cho cả lượt chụp và gửi kèm lệnh chụp |
| Dòng chữ chân ảnh | Số người trong chữ khác nhau | Đếm theo số chỗ dự kiến, không theo số khung nhận được |
| Chỗ đứng trong studio | Mỗi máy đặt một người ở một vị trí khác | Bố cục là dữ liệu (`resolveSeats`), dùng chung cho khung ngắm và ảnh cuối; điều chỉnh tay đi qua máy chủ |
| Bố cục và bối cảnh | Chủ phòng chọn "Dải ảnh", người khác vẫn ghép một hàng | `layout` đi kèm **cả** tin nhắn `setup` (để thấy trước) **và** lệnh `capture` (để có thẩm quyền) |

Khi máy A thiếu khung của ai đó, `recovery.ts` trước hết lấy khung cùng người ở lần chụp gần
nhất; nếu vẫn không có thì vẽ ô có tên. Chỗ đứng và số người vì thế không đổi. Dù đã phục
hồi, ảnh vẫn có thể khác máy khác — và người dùng cần biết điều đó.

Vì vậy mỗi máy gửi **một** gói `verification`: hash điểm ảnh cộng với số người, thứ tự
người, số ô, chế độ, bố cục, mốc thời gian, số khung thiếu và số khung phục hồi. Giao diện
chỉ báo "cùng ảnh, cùng N người, cùng M ô" khi **mọi trường** trùng; nếu lệch, nó nêu tên máy
và lý do (`nội dung`, `người`, `bố cục`, `khung`). Hash chỉ là một trường trong gói, không phải
bằng chứng duy nhất. Bản tin `digest` hash-only và banner "Identical on N/N devices" đã bị
loại bỏ vì tạo ra đường đối chiếu song song, dễ hiểu lầm.

Hash tính trên **điểm ảnh**, không trên tệp JPEG: bộ mã hoá JPEG của mỗi trình duyệt có thể
cho ra byte khác nhau từ cùng một bitmap, nên so tệp sẽ báo lệch giả. Máy chủ chỉ chuyển tiếp
gói này; nó không nhận điểm ảnh hay ảnh đã ghép.

### 14.7 Quyền riêng tư

| Dữ liệu | Đi qua đâu | Máy chủ thấy? |
| --- | --- | --- |
| Video | WebRTC trực tiếp giữa các máy | Không |
| Khung ảnh chụp | DataChannel trực tiếp | Không |
| Tên, trạng thái sẵn sàng | WebSocket tới máy chủ | Có (chỉ trong phiên) |
| Đồng ý chia sẻ khung (`consent`) | WebSocket tới máy chủ | Có (chỉ boolean trong phiên) |
| SDP / ICE | WebSocket tới máy chủ | Có (địa chỉ mạng) |
| Gói đối chiếu ảnh | WebSocket tới máy chủ | Có (hash + số đếm, **không** có điểm ảnh) |
| Ảnh đã ghép | Không đi đâu cả | Không |

Phòng tự đóng sau 30 phút không hoạt động hoặc 2 giờ kể từ lúc tạo. Khi phòng đóng, toàn
bộ trạng thái bị xoá — không có gì để tra cứu sau đó.

### 14.8 Ảnh nhóm trở thành tài liệu Snapora

Kết quả không phải một tệp chết. Nó được lưu thành `SnaporaDocument` với một **khung ẩn**
(`group-photo`, `group-photo-collage`, `group-photo-strip`) chỉ gồm một ô phủ kín đúng tỉ lệ
ảnh. Khung này không nằm trong thư viện khung vì nó không phải lựa chọn của người dùng — nó
là điểm đến khi mở một phiên ảnh nhóm.

Nhờ vậy ảnh nhóm xuất hiện trong Kỷ niệm, mở lại được trong Studio, thêm được chữ và nhãn
dán, và xuất lại ở độ phân giải đầy đủ mà không bị đóng khung hai lần.

### 14.9 Studio ảo: tách nền tại máy

Chế độ khung vẫn để lộ bản chất "năm ô video": mỗi người ngồi trong phòng riêng của mình, ánh
sáng khác nhau, hậu cảnh khác nhau. Studio ảo giải quyết đúng điểm đó.

**Đường ống** (`studio.ts`):

1. **Tách nền** bằng MediaPipe `selfie_segmenter` (250 kB) chạy trên WebAssembly + GPU của
   máy. Mỗi khung được thu nhỏ còn 256 px trước khi đưa vào mô hình — đủ chính xác và nhanh
   hơn nhiều so với chạy ở độ phân giải đầy đủ.
2. **Dựng mặt nạ alpha** từ xác suất của mô hình. `selfie_segmenter` trả hai lớp: chỉ số 0 là
   nền, **chỉ số 1 mới là người** — đọc nhầm lớp 0 khiến căn phòng/cây cối vẫn dính lại trong
   ảnh mà nhìn bề ngoài vẫn tưởng tách thành công. `mask.ts` dùng ngưỡng Otsu thay vì 0,5 cố
   định, dọn nhiễu đơn lẻ bằng median 3×3, rồi tạo viền mềm theo độ tin cậy; alpha mờ vẫn giữ
   màu gốc của người thay vì trộn với nền.
3. **Tinh chỉnh mặt nạ ở độ phân giải ảnh** (`matting.ts`). Mặt nạ 256 px **không** được phóng
   thẳng lên ảnh lớn: nó được nội suy lên cỡ đích rồi lọc lại bằng **lọc dẫn** (guided filter)
   với chính ảnh người làm ảnh dẫn, nên alpha bám theo cạnh thật của tóc và vai. Sau đó màu
   hỗn hợp ở dải bán trong suốt được thay bằng màu vùng chắc chắn gần nhất — đây là bước xoá
   quầng trắng/xám quanh đầu. Đường bao người được đo trên alpha **đã tinh chỉnh**, ở đúng độ
   phân giải đích: đo trên mặt nạ 256 px rồi nhân tỉ lệ sai vài pixel, đủ để mọi người trong
   ảnh cao thấp lệch nhau.
4. **Phối sáng từng người** (`harmonize.ts`). Đo tông trên vùng chắc chắn là người (bỏ nền
   phòng), rồi kéo về đích của bối cảnh theo bốn trục: phơi sáng, cân bằng trắng, tương phản,
   và gradient sáng trên→dưới. Mọi hệ số đều bị giới hạn hai đầu và nhân với độ mạnh người
   dùng chọn (0–100 %, 0 là tắt). Không bước nào đổi hình học khuôn mặt hay sinh chi tiết.
   **Trần điểm sáng:** kế hoạch được chiếu trên điểm sáng nhất của chính người đó (phân vị 99),
   tính cả gradient và pha màu; nếu vượt 0,96 thì cả kế hoạch được nội suy về phía "không làm
   gì". Lý do: trung bình cả silhouette bị **bộ quần áo** chi phối, nên người mặc đồ tối bị đẩy
   sáng 34 % để cái áo khớp tường — và mặt cháy trắng.
5. **Đo khung hình** (`framing.ts`). Từ chính mặt nạ alpha, dựng biên dạng bề rộng theo từng
   hàng rồi tìm đỉnh đầu, cổ và vai. Khoảng cách đỉnh đầu → cổ là **chiều cao đầu**; nhân với
   7,4 là ra chiều cao toàn thân ước lượng; tỉ lệ `phần nhìn thấy / toàn thân` cho biết camera
   ghi được bao nhiêu cơ thể. Đây là thông tin **duy nhất** mà bước xếp cần, và nó phải đo ở
   đúng độ phân giải đích.
6. **Xếp người** (`arrange.ts`). Hàm thuần, không canvas, nên khung ngắm và ảnh cuối không thể
   lệch nhau. Bốn quy tắc:
   - **Chuẩn hoá theo chiều cao đầu**, không theo silhouette. Hai người đứng cạnh nhau có đầu
     xấp xỉ bằng nhau bất kể camera ghi được bao nhiêu thân.
   - **Khung nhóm = khung chặt nhất** trong các thành viên. Nhóm chỉ được cắt bớt thân của
     người toàn thân (phần bị cắt vẫn nằm trong ảnh gốc), không bao giờ kéo dài người cận mặt —
     kéo dài là phải bịa cơ thể.
   - **Cùng một hàng đỉnh đầu và cùng hàng cắt**, nên vai và ngực thẳng hàng.
   - **Chặn thay vì đoán** khi dữ liệu không đủ: `headCut`, `tooFar`, `lowResolution`,
     `tooTight` (phủ < 0,19 — dưới ngưỡng đó trong khung không có vai).
7. **Đặt lên đường sàn chung và cắt khung theo nội dung.** Có sàn thì đáy vùng nhìn thấy nằm ở
   0,96 chiều cao (chân đứng trên sàn, có bóng đổ). Không có sàn (bán thân, cận mặt) thì đáy
   nằm **ngoài** mép dưới ảnh, để thân bị cắt ngang như ảnh chụp thật. Sau đó khung vẽ được
   cắt bớt phần nền trống phía trên — không bao giờ cắt vào tóc — nên ảnh nhóm đông người
   không còn là một dải người nằm dưới một khoảng trời trống.
8. **Áp một bộ phim duy nhất** lên toàn cảnh, như chế độ khung.

**Vì sao bỏ "người hai đầu nhỏ hơn 6 %".** Đó là phối cảnh giả: thu nhỏ người ở rìa để tạo
chiều sâu, trong khi không ai trong nhóm thực sự đứng xa hơn. Nó làm sai tỉ lệ của chính
những người cần đúng tỉ lệ nhất. Nay cỡ do khung hình quyết định, không do vị trí.

**Khi mô hình không chạy được** — CSP chặn WebAssembly, mạng chặn tệp, máy không có WebGL2,
hoặc mô hình không tìm thấy ai trong khung — người đó **không bị bỏ đi**. Họ được ghép bằng
khung mềm mép (mép mờ, pha màu nền vào rìa). Một khung hơi lộ liễu vẫn tốt hơn một người
biến mất khỏi tấm ảnh kỷ niệm.

**Trạng thái được nói rõ.** `studioStatus` trong snapshot là `idle | loading | ready |
unavailable`, và giao diện hiện đúng trạng thái đó. Trước khi có trường này, WebAssembly bị
CSP chặn đã khiến chế độ studio lặng lẽ rơi về ghép khung mà ảnh vẫn ra bình thường — không
ai phát hiện được. Đây là bài học được ghi lại thành thiết kế: **không có thất bại im lặng**.

**Chi phí.** Bộ chạy khoảng 15 MB, tách thành chunk riêng và chỉ tải khi người dùng chọn
studio. Gói chính gần như không đổi (+1,6 kB). Đánh đổi có chủ đích: người chỉ chụp một mình
không phải tải 15 MB không cần thiết.

**Hai cấp chất lượng, một phép dựng.** Khung ngắm và ảnh cuối gọi **cùng** `cutoutFrom`,
cùng `paintSceneBackdrop`, cùng `drawSoftPanel` và cùng bảng chỗ đứng; chỉ khác `quality`
(bán kính lọc dẫn nhỏ hơn cho khung ngắm) và kích thước đầu ra. Nhờ vậy không tồn tại đường
nào để "cái thấy trước" khác "cái nhận được".

**Giới hạn.** Mô hình được huấn luyện cho *người*, không phải cho *chất lượng studio*. Nó
không tách được tóc bay, không xử lý được hai người chồng lên nhau trong cùng một khung, và
có thể nhận nhầm vật thể lớn màu da. Lọc dẫn chỉ dùng **độ sáng** làm ảnh dẫn, nên tóc cùng
độ sáng nhưng khác màu với nền sẽ không được bám đúng; đây không phải alpha matting đầy đủ
cho khăn voan hay kính. Phối sáng là phép quang trắc, không phải relighting. Số đo và giới
hạn chi tiết: `QUALITY-REPORT.md` mục 4.7.

### 14.10 Chọn giải pháp: vì sao MediaPipe

Ba lựa chọn đã cân nhắc:

| Giải pháp | Ưu | Nhược |
| --- | --- | --- |
| **MediaPipe `selfie_segmenter`** | Chạy GPU, ổn định, mô hình 250 kB, API gọn | Bộ chạy 15 MB |
| TF.js + BodyPix | Bộ chạy nhỏ hơn (~2 MB) | Đã ngừng phát triển; chất lượng kém hơn rõ rệt |
| Tự viết segmentation | Không phụ thuộc | Không khả thi trong phạm vi dự án |

Chọn MediaPipe vì đây là thành phần **quyết định chất lượng sản phẩm**, và 15 MB tải một lần
(không bắt buộc) là cái giá chấp nhận được cho một tính năng tạo ra khác biệt thật. Việc tải
được tách khỏi gói chính nên không ảnh hưởng người không dùng.

### 14.11 Khung ngắm và sắp chỗ đứng

Chế độ studio chỉ có giá trị nếu người dùng **thấy trước** mình sẽ đứng ở đâu. Không có
khung ngắm thì họ chỉ biết bố cục sau khi đã chụp — và khi ảnh sai thì đã muộn.

**Một phép dựng, hai nơi dùng.** `preview.ts` không vẽ một hình minh hoạ riêng. Nó gọi đúng
`planArrangement`, `paintSceneBackdrop`, `drawCutoutAt` và `drawSoftPanel` mà
`composeStudioPhoto` dùng — cùng một hàm xếp, cùng một bộ vẽ. Hệ quả là ba thứ không thể lệch
nhau: cái người dùng thấy, cái người dùng nhận, và cái người kia nhận.

**Bố cục là hàm thuần, không phải kết quả của thao tác.** `planArrangement(subjects, width,
height)` nhận danh sách người kèm khung hình đo được và trả về vị trí + hệ số phóng + hàng
đỉnh đầu. Không phụ thuộc ai chỉnh trước, ai chỉnh sau, hay máy nào đang mở. Vị trí người
dùng kéo là toạ độ **tuyệt đối**, nên hai người cùng chỉnh một chỗ vẫn hội tụ về một bố cục
thay vì cộng dồn lệch.

**Hai độ phân giải, một bố cục.** Khung ngắm vẽ ở 960×600, ảnh cuối ở 2400×1500, và hàm xếp
nhận `width`/`height` của đích nên bố cục tỉ lệ y hệt ở cả hai. Phần cắt khung theo nội dung
thì **chỉ áp cho ảnh cuối**: nó chỉ bỏ nền không có ai, nên vị trí và cỡ từng người trong
khung ngắm vẫn giống hệt ảnh nhận được. Khung ngắm không phải chịu thêm một phép biến đổi
tỉ lệ nào — thứ dễ làm nó lệch khỏi ảnh cuối hơn là giúp.

**Điều chỉnh đi qua máy chủ.** `arrange` được chuẩn hoá ở máy chủ (`sanitizeSeat`) trước khi
phát lại: một toạ độ `NaN` hay vô cực từ máy khách sẽ làm phép vẽ của **mọi** máy trong
phòng sinh ra ảnh trắng. Máy chủ cũng giữ bảng chỗ đứng và gửi kèm `welcome`, nên người vào
sau thấy đúng bố cục đã sắp thay vì bắt đầu lại từ vị trí mặc định.

Ai chỉnh được chỗ nào: **mỗi người chỉnh chỗ của mình, chủ phòng chỉnh được chỗ của mọi
người** — đúng như một nhiếp ảnh viên sắp lại đội hình.

**Mức phối sáng cũng là trạng thái của phòng**, không phải thiết lập cục bộ: nó thay đổi
điểm ảnh, nên hai máy dùng hai mức khác nhau sẽ ghép ra hai tấm ảnh khác nhau từ cùng khung
hình gốc. Vì vậy `harmonize` (0–100) đi kèm **cả** `setup` lẫn `capture`, được chuẩn hoá ở
máy chủ (`sanitizeHarmonize`) và chỉ chủ phòng đổi được. Cùng lý do với `layout`: tin nhắn
`setup` có thể mất, còn lệnh chụp là bản có thẩm quyền.

**Chi phí.** Tách nền là phần đắt nhất, nên nó chạy ở một vòng riêng, tuần tự (mô hình chỉ có
một phiên bản), tự giãn nhịp theo thời gian đo được: `clamp(đo được × 2, 180 ms, 1600 ms)`.
Vòng vẽ chỉ ghép các mảnh đã cắt sẵn nên vẫn mượt khi máy yếu. Kích thước bộ đệm là 960×600,
và nhịp vẽ bị chặn ở 30 hình/giây — quá mức đó mắt không nhận thêm gì mà pin thì có.

Khi mô hình không chạy được, khung ngắm vẽ **khung mềm mép** — đúng như tấm ảnh cuối sẽ ra.
Đây là chủ ý: khung ngắm phải trung thực, kể cả khi trung thực nghĩa là xấu hơn.

### 14.12 Giữ chỗ khi mất kết nối

Trước đây socket đóng là máy chủ xoá người ngay. Hệ quả: `resume` **không bao giờ** thành
công — token còn đó nhưng chỗ đã mất — nên mọi lần rớt Wi-Fi đều bị đẩy ra khỏi phòng, và
bài kiểm thử `resume` vẫn xanh vì nó gọi thẳng sổ đăng ký mà không đi qua đường đóng socket.

Nay khi socket đóng, người đó được đánh dấu `offlineSince` và **giữ chỗ** trong
`RESUME_GRACE_MS` (25 giây):

- Họ biến khỏi danh sách `peers()` ngay — với người khác, họ đã rời phòng.
- Chỗ vẫn tính vào giới hạn 5 người, để người thứ sáu không chen vào chỗ đang chờ.
- Quyền chủ phòng chuyển cho người **còn online** sớm nhất; nếu cả phòng offline thì để
  nguyên, ai quay lại trước người đó tiếp tục làm chủ.
- Vòng dọn chạy mỗi 20 giây thu hồi chỗ đã hết hạn.

Một chi tiết dễ sai: khi resume, máy chủ đóng socket cũ, và sự kiện `close` của nó sẽ đánh
dấu người vừa kết nối lại là "mất kết nối". Vì vậy `socketAdapter` phải trả về **cùng một
adapter** cho mỗi socket (cache bằng `WeakMap`) để phép so sánh danh tính trong `close` có
nghĩa.

---

## 15. PWA và chế độ offline

Service worker (`public/sw.js`) chỉ xử lý các yêu cầu `GET` cùng origin:

| Đường dẫn | Chiến lược | Lý do |
| --- | --- | --- |
| Điều hướng SPA | Network-first, cache key `/index.html` | Mở lại mọi route khi offline mà chỉ lưu một shell |
| `/assets/*`, `*.woff2` | Cache-first | Tên tệp có hash, nội dung không đổi |
| `/icons/*`, manifest, demo | Stale-while-revalidate | Nhỏ, đổi hiếm |
| `/rtc*`, `/healthz` | Network-only | Không được phép trả kết quả cũ cho tín hiệu phòng |
| `/mediapipe/*` | Không cache | Mô hình ~15 MB chỉ tải khi dùng studio, tránh làm đầy thiết bị |

`isCacheable()` từ chối phản hồi `opaque`, `no-store`, `private` hoặc có `Set-Cookie`. Websocket
và WebRTC không đi qua `fetch`, nên service worker không can thiệp vào phiên Together — đây là
lý do cập nhật worker vẫn cần xác nhận của người dùng. Worker mới được giữ ở trạng thái
`installed`; `SKIP_WAITING` chỉ được gửi khi bấm nút "Cập nhật". `controllerchange` phát ra cả
lần cài đầu (`clients.claim()`), nên cờ `updateReady` chỉ bật sau khi người dùng thực sự bấm.

`core/pwa/controller.ts` là nguồn trạng thái `online / storage / update` cho `PwaStatus` và
trang Memories. Khi IndexedDB bị chặn, `getBackend()` trả backend bộ nhớ và giao diện ghi rõ
"lưu tạm"; `requestPersistence()` chỉ được gọi từ nút bấm của người dùng. Ảnh cá nhân, token
phòng và cấu hình ICE **không** bao giờ vào Cache Storage—chúng thuộc IndexedDB hoặc bộ nhớ
phiên.

## 16. Snapora Motion

Motion không tạo engine dựng hình riêng. `core/motion/frames.ts` gọi chính
`renderToCanvas(doc, template, …)`, chỉ đổi ba thứ giữa các khung: ảnh trong ô, độ mờ overlay
và phép biến đổi ảnh (Ken Burns nhẹ cho video). Overlay được scale theo khung mới bằng
`scaleOverlays`; template full-bleed (`motionTemplate`) vẫn là dữ liệu `Template` bình thường.

| Chế độ | Đầu ra | Cấu hình |
| --- | --- | --- |
| `gif`, `boomerang`, `strip` | GIF89a, bảng màu 256, LZW tự viết | 360×540 / 480×854, 8 khung, 8–12 fps |
| `video`, `cinematic`, `social` | WebM hoặc MP4 tuỳ `MediaRecorder.isTypeSupported` | 640×360 hoặc 480×854, 24–36 khung, 12 fps |

`encodeGif()` lượng tử hoá bằng bảng 6×6×6 + 40 mức xám và dithering Bayer; `lzwEncode()` tăng
độ dài mã ở `nextCode ≥ 2^size` theo đúng early-change của GIF. `countGifFrames()` đi theo cấu
trúc khối, không tìm byte `0x2C` bừa bãi. `encodeVideo()` push khung vào một canvas đã
`captureStream(fps)`, dừng track trong `finally`, không ghi âm và không dùng ngưỡng kích thước
tuỳ tiện để từ chối bản ghi hợp lệ.

Mọi khung được giải phóng (`width = height = 0`) sau khi mã hoá. Nếu document đổi trong lúc
đang mã hoá, `MotionPanel` giữ khung cũ trong `pendingReleaseRef` cho tới khi `render()` kết
thúc, tránh đọc canvas rỗng. Tab Motion chỉ mount khi người dùng mở, nên không tốn bộ nhớ khi
không dùng. Preview là khung đầu tĩnh; khả năng phát lại trong UI chưa có — xem mục 7.11 của
báo cáo kiểm định.

---

## 15. Nâng cấp Composition Engine (tháng 12/2026)

### 15.1 Vấn đề đã giải quyết

Schema v2 (`SnaporaDocument`) đã có `background`, `frame` và `photoLayers` nhưng:
- `paintDocument()` không render `background` và `frame` — renderer bỏ qua hai trường này.
- `photoLayers` không được vẽ.
- Không có UI panel để người dùng chỉnh `background`, `frame` và quản lý `photoLayers`.

### 15.2 Giải pháp

**Renderer mở rộng (không thay thế):**

Đường render vẫn là `paintDocument()` duy nhất. Thêm ba bước mới vào đúng thứ tự:

```
1. Nền template          (cũ — dự phòng và cơ sở)
2. Background tự dựng    (MỚI — solid / gradient / image)
3. Template layers       (cũ — slot, text, rect, v.v.)
4. Photo layers          (MỚI — ảnh tự do với clip path, border, shadow)
5. Overlay              (cũ — text và sticker)
6. Frame                (MỚI — viền ngoài cùng)
```

**Thứ tự đảm bảo:** `background` nằm dưới template layers (không phủ lên slot), `photoLayers` nằm trên slot nhưng dưới overlay, `frame` luôn trên cùng.

**PhotoLayer rendering:**
- Hỗ trợ 6 hình dạng clip: `rect`, `rounded`, `circle`, `arch`, `oval`, `cutout`
- Hỗ trợ bóng đổ, viền, opacity, transform riêng (zoom, offset, rotate, flip)
- `cutout` giả định alpha đã được nhúng bởi segmentation engine — không cần clip path đặc biệt

**Background rendering:**
- `solid`: fill màu
- `gradient`: linear gradient theo góc độ CSS
- `image`: cover/contain, blur, dim overlay — dùng `getPreset('original')` để ảnh nền không bị áp film của document
- `transparent`: không vẽ gì, dùng khi export PNG với nền trong suốt
- `template`: giữ nguyên màu `template.background`

**Frame rendering:**
- Vẽ stroke với `roundedRectPath`, hỗ trợ inset để viền không bám sát mép

### 15.3 UI mới trong Studio

Hai tab mới trong sidebar:

| Tab | Nội dung |
|-----|----------|
| **Nền (Background)** | Chọn loại nền, màu, gradient presets, upload ảnh nền, blur, dim; bật/tắt và chỉnh viền tác phẩm |
| **Ghép (Composition)** | Upload ảnh vào photoLayers, danh sách lớp, sắp xếp thứ tự, chỉnh hình dạng/kích thước/xoay/opacity/shadow/viền/màu từng lớp |

**StudioCanvas mở rộng:**
- Thêm vùng bấm và handles resize (4 góc: NW/NE/SW/SE) cho `photoLayers`
- Kéo lớp để di chuyển, kéo handle để resize
- Chọn lớp tự động chuyển sang tab Composition

### 15.4 Quyết định thiết kế

**Không dùng Konva/Fabric.js:** Bundle weight ~300KB+ không xứng với việc tự viết <500 dòng canvas logic. Hệ thống Canvas API trực tiếp hoạt động tốt với mô hình dữ liệu đã có.

**Không dùng WebGL cho ảnh nền:** Ảnh nền chỉ render một lần, kết quả được cache trong FilterCache — không cần shader pipeline.

**Giữ nguyên FilterCache:** Ảnh nền dùng `getPreset('original')` với neutral adjustment → cache key khác với ảnh trong slot → không có xung đột cache.

**Tương thích ngược:** Mọi document v1 và v2 cũ vẫn render đúng — `background.kind === 'template'` và `frame.enabled === false` là mặc định, renderer bỏ qua nếu không có nội dung.

### 15.5 Tác động bundle

| File | Trước | Sau | Chênh lệch |
|------|-------|-----|------------|
| `index.js` (thô) | 498.9 KB | 549.8 KB | +50.9 KB |
| `index.js` (gzip) | 152.5 KB | 165.1 KB | +12.6 KB |

Tăng do 2 panel UI mới + renderer mở rộng + handlers. `vision_bundle` không đổi (154 KB).
