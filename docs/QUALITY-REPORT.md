# Báo cáo kiểm định chất lượng — Snapora

Ngày kiểm định: 07/12/2026 · Cập nhật lượt ảnh nhóm: 08/12/2026 · Môi trường: Windows 11, Node 22.23.4, Chromium 159 (Playwright)

Báo cáo này ghi lại **những gì đã thực sự được kiểm chứng**, kết quả đo được, và những
giới hạn còn tồn tại. Không có số liệu nào trong đây được suy đoán.

> **Sửa lại kết luận cũ.** Bản báo cáo trước dùng "hai máy ra ảnh cùng kích thước" làm bằng
> chứng rằng hai máy ra cùng một tấm ảnh. Đó là bằng chứng sai. Mục 4 nay đối chiếu **nội
> dung + số người + số ô + bố cục + độ đầy đủ của khung**, không chỉ hash. Bản báo cáo đó
> cũng chép sai ba chỗ: "chưa tách nền người thật", "chưa có PWA/offline" và "chưa có
> Motion" — nay đã có kết quả kiểm chứng thật, được ghi rõ ở mục 4.5, 3 và 7. Những gì vẫn
> chưa làm được (thiết bị vật lý, TURN thật, Firefox/WebKit) vẫn được giữ nguyên ở mục 9.

> **Lượt ảnh nhóm (08/12/2026).** Mục **4.11** ghi lại việc sửa **nguyên nhân gốc** của lỗi
> "cái đầu khổng lồ": bộ ghép cũ chuẩn hoá theo chiều cao silhouette, nay chuẩn hoá theo
> **chiều cao đầu** và lấy khung chặt nhất của cả nhóm. Kèm theo là ba cách đã thử và **đã
> bỏ** (chặn bằng bề rộng vai, tìm cổ bằng cực tiểu cửa sổ, dò mặt bằng BlazeFace) — giữ lại
> làm kết quả âm tính kèm số đo, để không ai thử lại lần nữa. Mục 4.8 được **đo lại** sau khi
> nới chặn phơi sáng. Mục **11** là kết luận GO / NO-GO tách riêng.

---

## 1. Tổng hợp

| Hạng mục | Số lượng | Kết quả |
| --- | --- | --- |
| Unit test (Vitest) | 231 test / 21 tệp | 231 đạt |
| End-to-end production (Playwright) | 49 lượt (desktop 41 + mobile 8) | 48 đạt, 1 bỏ qua có điều kiện |
| Kiểm chứng engine trên máy dev | 14 bài, chạy 13 (1 bỏ qua có điều kiện: dò mặt) | 13 đạt |
| Accessibility (axe-core, WCAG 2.2 AA) | 5 màn hình (thêm sảnh nhóm) | 0 vi phạm serious/critical |
| TypeScript strict (`tsc --noEmit`) | toàn dự án | 0 lỗi |
| Production build | 1 | thành công |
| Ngôn ngữ | 2 (vi mặc định, en) | khớp khoá 1 : 1 |
| Người trong một phòng (đã kiểm) | 5 context trình duyệt | 5/5 đạt, cùng nội dung và cấu trúc ảnh |

Chạy lại:

```bash
npm test                   # 231 unit test
npm run test:e2e           # 49 lượt: desktop + mobile
npm run test:e2e:engine    # 14 bài trên máy dev: ảnh/video người thật, dựng ảnh nhóm, phối sáng A/B, mã hoá GIF/video
npm run build              # typecheck + build
```

---

## 2. Unit test

Toàn bộ chạy trong Node với jsdom, không cần trình duyệt. 21 tệp, 231 test.

| Tệp | Số test | Nội dung được kiểm |
| --- | --- | --- |
| `core/color/pipeline.test.ts` | 10 | Preset gốc trung tính tuyệt đối; LUT đơn điệu cho cả 10 preset; ảnh không đổi khi lọc trung tính; preset mono cho ba kênh bằng nhau; nhiễu hạt tất định theo seed; điều chỉnh sáng đơn điệu; cache trả cùng thực thể |
| `core/templates/templates.test.ts` | 9 | 13 template: id duy nhất, chỉ số khung liên tục, khung nằm trong canvas, **khung không chồng lấn**, chữ nằm trong canvas, tỷ lệ in khớp tỷ lệ pixel |
| `core/document/document.test.ts` | 23 | Mọi phép biến đổi là thuần (không sửa tham số); đổi template giữ/cắt khung đúng; reset giữ ảnh; overlay thêm/sửa/nhân bản/xoá; `normalizeDocument` vá dữ liệu hỏng; overlay được kéo vào trong khi đổi khung |
| `core/capture/session.test.ts` | 8 | Đếm ngược chính xác; chụp tuần tự hết khung; tắt auto dừng sau một ảnh; countdown 0 chụp ngay; huỷ giữa chừng không chụp thêm; **không chụp chồng**; dispose chặn mọi phát tín hiệu |
| `core/storage/repository.test.ts` | 10 | Lưu/đọc phiên; sắp xếp theo thời gian; cập nhật thay vì nhân bản; truy vấn ảnh theo phiên; xoá phiên kèm ảnh; từ chối document hỏng; ghi nhớ phiên cuối; báo dung lượng/thời gian lưu tạm |
| `core/export/encode.test.ts` | 8 | DPI tính đúng (300 dpi ở kích thước thiết kế, 600 dpi khi gấp đôi); template không có kích thước in trả `null`; tên tệp; định dạng byte; **ghi DPI vào header JFIF** |
| `core/render/geometry.test.ts` | 6 | Cover/contain; không chia cho 0; fit giữ tỷ lệ |
| `core/together/transfer.test.ts` | 14 | Chia khung thành gói 12 KB; header nhị phân 9 byte; từ chối gói sai magic; ghép lại đúng từng byte; **CRC32 khớp vector chuẩn và phát hiện lệch một bit**; khung sai CRC bị loại và báo hỏng; mảnh trùng không được đếm hai lần; giới hạn 4 lượt truyền song song; vượt 3 MB bị từ chối; **chuyển tiếp khung mang đúng `ownerId`** |
| `core/together/layout.test.ts` | 10 | Ba bố cục sinh đúng số panel (2–5); panel nằm trong khung; không chồng lấn; thứ tự vẽ ổn định; kích thước ảnh nhóm khớp template ẩn; jitter tất định theo seed; biên layout là hằng số |
| `core/together/composition.test.ts` | 11 | Chuẩn hoá phơi sáng trả gain đúng; ngưỡng `needsNormalization`; **thiếu một khung không làm ai đổi chỗ**; số chỗ luôn bằng số người; bố cục tính theo số chỗ nên vị trí không đổi khi thiếu người |
| `core/together/studio.test.ts` | 13 | `sanitizeSeat` kẹp toạ độ/cỡ và **từ chối `NaN`, vô cực, kiểu sai**; chỗ mặc định dàn đều và đối xứng; **mặc định không ai bị phóng hay thu nhỏ — cỡ do khung hình quyết định**; **điều chỉnh chỉ đổi đúng người được chỉnh**; điều chỉnh của người đã rời không tạo ra chỗ thừa; hai máy cùng đầu vào cho ra cùng bố cục; hai chế độ ghép giữ cùng thứ tự |
| `server/rooms.test.ts` | 29 | Tạo phòng sinh mã 8 ký tự; join/resume bằng token; trùng tên bị từ chối; phòng đầy ở 5 người; rời phòng giải phóng chỗ; broadcast chỉ tới người còn lại; sweep xoá phòng hết hạn; **cấp `seq` tăng dần khi ba người vào cùng mili giây**; giữ nguyên `seq` khi vào lại; người vào sớm nhất kế nhiệm chủ phòng; **socket đóng vẫn giữ chỗ và resume được**; chỗ đang giữ vẫn tính vào giới hạn 5 người; hết hạn giữ chỗ thì token cũ mất giá trị; quyền chủ phòng chỉ trao cho người còn online; **người quay lại sau khi cả phòng offline được trao quyền**; chủ cũ quay lại thì vào vai khách; lưu/xoá/kiểm tra chỗ đứng studio; **đồng ý chia sẻ khung được lưu và xoá đúng phòng** |
| `i18n/i18n.test.ts` | 13 | `vi` và `en` có **cùng tập khoá**; không khoá thừa/thiếu; không giá trị rỗng; tham số nội suy khớp giữa hai ngôn ngữ; số nhiều qua `Intl.PluralRules`; fallback về `vi`; định dạng ngày/số theo locale |
| `core/together/matting.test.ts` | 11 | Nội suy song tuyến **không lệch nửa pixel** (hai điểm kề cạnh đối xứng quanh 0,5); mặt nạ hằng số giữ nguyên; **lọc dẫn làm mép dốc hơn hẳn** mặt nạ phóng thô (0,25 → ≥ 0,45 bước nhảy mỗi pixel) mà vẫn giữ vùng chắc chắn; ảnh phẳng thì không tự bịa cạnh; `strength 0` trả đúng bản nội suy; alpha luôn nằm trong 0..1; **khử nhiễm thay màu hỗn hợp ở viền bằng màu chủ thể** và không đụng vùng đặc hay nền xa; mặt nạ rỗng trả 0 thay vì lỗi |
| `core/together/harmonize.test.ts` | 14 | Đọc `#rrggbb`/`#rgb`, màu hỏng trả xám thay vì `NaN`; **đo tông bỏ qua điểm trong suốt**; người sáng trên phông tối bị kéo tối, người tối trên phông sáng được kéo sáng; `strength 0` là tắt hẳn (kế hoạch trung tính); gradient và pha màu tăng theo độ mạnh; áp kế hoạch trung tính không đổi một điểm ảnh; **không sửa điểm trong suốt**; đèn phía trên làm hàng trên sáng hơn hàng dưới; màu bóng đổ lấy từ sàn bối cảnh; **áo tối không kéo mặt lên quá 15 % và không điểm nào chạm trần**; **trần điểm sáng chặn đúng chỗ, không cần thống kê ánh sáng riêng** |
| `core/together/framing.test.ts` | 11 | Phân loại toàn thân / bán thân / cận mặt từ tỉ lệ phủ; phát hiện đầu bị cắt mép trên; **không nhầm vai thành đầu** ở người đứng xa; đo được khi không có cổ rõ; mặt nạ rỗng trả `null`; **nhiễu ba điểm ảnh lạc không kéo được đỉnh đầu**; số học của hàng cắt; biên bốn mức khung |
| `core/together/arrange.test.ts` | 13 | Mọi người cùng cỡ đầu; **người cận mặt không bị phóng to**; khung hỗn hợp lấy người chặt nhất và cắt bớt người toàn thân; khung cận mặt không có sàn; bốn loại chặn (`headCut`, `tooFar`, `lowResolution`, `tooTight`); năm người vẫn nằm trong khung; tôn trọng vị trí người dùng kéo; nhân hệ số cỡ; **cắt bớt nền trống phía trên nhưng không cắt vào tóc**; **nhóm toàn thân cắt xong thì đầu gần mép trên, chân gần mép dưới** |
| `core/together/mask.test.ts` | 6 | Ngưỡng Otsu trên ảnh hai lớp và ảnh một màu; median loại nhiễu điểm; **mặt nạ rỗng/NaN bị từ chối**; cùng đầu vào cho cùng mặt nạ |
| `core/together/recovery.test.ts` | 5 | Khung rỗng/sai MIME/kích thước nhỏ bị loại; lấy khung cùng người ở lần gần nhất; **không bao giờ dùng ảnh của người khác**; hết khung thì trả ô có tên; báo cáo phục hồi tất định |
| `core/motion/gif.test.ts` | 4 | Bộ giải mã LZW độc lập giải lại đúng dãy chỉ số (kể cả dãy lặp dài); lượng tử hoá nằm trong bảng 256 màu; **đếm khung theo cấu trúc GIF** |
| `core/motion/frames.test.ts` | 3 | GIF đi vòng từng ảnh; **Boomerang đi tới rồi lui đúng ô ngoặt**; mọi chế độ có fps/kích thước hợp lệ |

---

## 3. End-to-end

Chạy trên Chromium với camera giả lập (`--use-fake-device-for-media-stream`), bản build
production phục vụ qua Node server (`npm run preview`). 39 kịch bản nằm trong 8 tệp spec;
project `desktop` (1440×900) chạy tất cả, project `mobile` (Pixel 7) chạy lại nhóm
`responsive` (8 kịch bản, gồm 5 lượt đo tràn ngang theo route).

| Project | Lượt chạy | Kết quả |
| --- | --- | --- |
| `desktop` | 39 | 38 đạt, 1 bỏ qua có điều kiện |
| `mobile` | 8 | 8 đạt |

Lượt bỏ qua là bài "menu di động mở và đóng được": nó tự skip khi khung nhìn ≥ 768 px
(`test.skip(...)`), vì menu hamburger không tồn tại trên desktop. Trên project `mobile`
bài này chạy và đạt.

Ngoài bản production, `npm run test:e2e:engine` chạy 10 bài trên máy dev (Vite), import
trực tiếp module engine để kiểm chứng những thứ bản đóng gói không kiểm tra trực tiếp được:
tách nền ảnh
người thật, tách nền video người thật, đối chứng cắt nền cũ/mới, thời gian cắt nền ở hai cấp
chất lượng, phối sáng một người, nhất quán ánh sáng giữa hai người ở hai nguồn sáng khác nhau,
giải mã GIF bằng ImageDecoder của trình duyệt và phát lại video bằng thẻ `<video>`. Cả 10 bài
đạt; chi tiết ở mục 4.5–4.8 và 7.

### Luồng chính đã kiểm chứng

| Kịch bản | Điều được xác nhận |
| --- | --- |
| Chụp đủ bốn khung | Camera mở ở 1920×1080, đếm ngược chạy, đủ 4/4 ảnh, chuyển sang studio thành công |
| Chỉnh sửa và xuất | Đổi film stock áp dụng lên canvas; hộp thoại export hiển thị **600×1840 px, 2×6,13 in, 300 dpi**; tệp tải về là JPEG thật, **đọc header cho đúng 600×1840 và density 300 dpi** |
| Chụp lại một khung | Vẫn giữ 4/4, các khung khác không mất |
| Camera tắt khi rời trang | Không còn `video.srcObject` nào sau khi chuyển sang studio |
| Thư viện khung | Đủ 13 thẻ, bấm vào mở booth với đúng `?template=` |
| Canvas thật | Đọc pixel từ canvas xác nhận đã vẽ nội dung, không phải ảnh tĩnh |
| Tràn ngang | 0 px ở cả 5 route (`/`, `/booth`, `/studio`, `/together`, `/memories`), trên desktop và Pixel 7 |
| Menu di động | Mở/đóng được, có `aria-expanded` |
| Nút chụp trên di động | Nằm trong vùng nhìn thấy |
| PWA offline | Service worker cài và điều khiển trang; tắt mạng ở cấp context vẫn mở lại `/booth`, chụp đủ 4 khung, đổi film và tải JPEG **600×1840**; `/together` báo rõ khi offline |
| Motion từ studio | Sau khi chụp, tab Motion dựng khung preview; tệp tải về có header `GIF89a`, kích thước và trailer hợp lệ, lớn hơn 10 KB |
| Cài đặt SW lần đầu | Không hiện banner "có bản cập nhật" chỉ vì `claim()` phát `controllerchange` |

### Accessibility (axe-core)

Quét với tag `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` trên Landing, Booth,
Studio, Memories và Together. Ngưỡng chặn: `serious` và `critical`.

**Kết quả: 0 vi phạm.** Bốn nhóm lỗi đã phát hiện và sửa trong quá trình kiểm định:

1. **Tương phản màu** — `ink-40` (#7a7a7a) chỉ đạt 4,1 : 1 trên nền kem; nhiều nhãn dùng
   `text-ivory/35–45` chỉ đạt 3,5 : 1 trên nền đen; nút vermilion với chữ trắng đạt 3,1 : 1.
   Đã sửa: `ink-40` → #6e6e6e, nâng độ đục của chữ trên nền tối lên tối thiểu 50 %, và đổi
   nút accent sang chữ Obsidian trên Vermilion (6,0 : 1).
2. **Tên truy cập không khớp chữ hiển thị** — các nút khung ảnh có `aria-label` không chứa
   số thứ tự đang hiển thị. Đã sửa bằng cách đưa chữ số vào nhãn hoặc đánh `aria-hidden`
   cho chữ trang trí.
3. **Chữ mờ trên trang Together** — nhãn trạng thái dùng `text-ivory/25–45` (2,9–3,5 : 1)
   và chú thích lựa chọn bố cục dùng `opacity-55` (3,2 : 1). Đã nâng lên `text-ivory/60`
   và thay `opacity` bằng màu chữ tường minh (`text-obsidian/65`, `text-ivory/60`), đạt
   6,8 : 1 và 5,1 : 1.
4. **Nút chuyển ngôn ngữ** — `aria-label` chỉ ghi "Chuyển sang tiếng Anh" trong khi chữ hiển
   thị là "EN", vi phạm `label-content-name-mismatch` (WCAG 2.5.3). Đã sửa để nhãn bắt đầu
   bằng chính chữ hiển thị: `"EN — Chuyển sang tiếng Anh"`.

Ngoài axe, có test riêng cho: thứ tự tab tới nút chụp, link "Skip to content" nhận focus
đầu tiên, và nút chụp có nhãn truy cập được.

---

## 4. Snapora Together — kiểm chứng

### 4.1 Cách chứng minh "cùng một tấm ảnh"

Kích thước ảnh **không** chứng minh được nội dung. Hai máy có thể cùng ra 2400×1500 nhưng
một bên có người A ở ô của người B, hoặc một ô trống vì thiếu khung. Vì vậy hệ thống được
kiểm chứng bằng ba lớp độc lập:

1. **Gói đối chiếu ngữ nghĩa do chính ứng dụng gửi.** Sau khi ghép, mỗi máy gửi một
   `verification` gồm hash điểm ảnh **và** số người, thứ tự người, số ô, chế độ, bố cục, mốc
   thời gian, số khung thiếu và số khung phục hồi (`core/together/digest.ts`,
   `core/together/room.ts`). Giao diện chỉ báo đồng thuận khi **mọi trường** trùng nhau; nếu
   lệch, nó nêu tên máy và lý do cụ thể.
2. **Hash điểm ảnh tính lại trong bài kiểm thử**, bằng một thuật toán khác (FNV-1a trên ảnh
   thu nhỏ 120 px) — không dùng lại code của ứng dụng.
3. **Bất biến về bố cục**: thứ tự chỗ ngồi do máy chủ cấp (`seq`), số chỗ bằng số người dự
   kiến chứ không bằng số khung nhận được, và mốc thời gian in lên ảnh do chủ phòng chốt một
   lần. Ba thứ này loại bỏ ba nguồn lệch phổ biến nhất.

Bản trước có thêm một tin nhắn `digest` chỉ chứa hash và một banner "Identical on N/N
devices". Đó là đường song song, dễ hiểu nhầm rằng **hash trùng là đủ**. Đã loại bỏ cả hai:
`verification` là nguồn duy nhất; riêng hash vẫn được giữ **bên trong** gói đó để so nội dung.

### 4.2 Kết quả đo được

| Chỉ số | Giá trị |
| --- | --- |
| Ảnh nhóm — kích thước | **2400 × 1500 px** (bố cục `studio`) |
| Hai máy — đối chiếu nhiều lớp | **Trùng khớp**, giao diện hiện "Same image, same 2 people, same N slots" |
| Năm máy — đối chiếu nhiều lớp | **Trùng khớp trên cả 5**, giao diện hiện "Same image, same 5 people, same N slots" |
| Tên tệp tải về | `snapora-together-<mã>.jpg` |
| `/healthz` | `{"ok":true,"rooms":0}` |
| `/rtc-config` | trả danh sách ICE server, thêm TURN bằng biến môi trường |

### 4.3 Phạm vi của bài kiểm thử 5 người

Bài `e2e/together-five.spec.ts` mở **5 context trình duyệt độc lập**, mỗi context có camera
riêng, dựng lưới WebRTC đầy đủ (10 kết nối), chờ `5/5 ready`, chụp và so hash trên cả 5.

**Điều này chứng minh:** phần mềm xử lý đúng 5 phiên đồng thời; lưới, đồng bộ và ghép ảnh
không phụ thuộc vào số người; thứ tự chỗ ngồi ổn định ở 5 người.

**Điều này KHÔNG chứng minh:** hành vi trên 5 thiết bị vật lý ở 5 mạng khác nhau. Cả 5
context chạy trên cùng một máy, cùng một tiến trình Chromium, qua loopback — không NAT,
không mất gói, không lệch đồng hồ thật. Vì vậy **không được** đọc kết quả này thành "đã hỗ
trợ ổn định 5 người trên Internet".

### 4.4 Lỗi thật đã phát hiện khi kiểm chứng

Sáu lỗi dưới đây chỉ lộ ra khi chạy thật hoặc khi viết bài kiểm thử mới, không thể thấy bằng đọc mã:

| Lỗi | Triệu chứng | Cách sửa |
| --- | --- | --- |
| CSP chặn WebAssembly | Mô hình tách nền không khởi động, chế độ studio **lặng lẽ** rơi về ghép khung mà ảnh vẫn ra bình thường | Thêm `'wasm-unsafe-eval'` vào `script-src`; đưa trạng thái mô hình lên giao diện để không bao giờ thất bại trong im lặng |
| Máy chủ trả `.wasm` sai MIME | `instantiateStreaming` từ chối biên dịch | Thêm `application/wasm` vào bảng MIME |
| Mặt nạ rỗng ⇒ người biến mất | Nếu mô hình không tìm thấy ai, canvas cắt ra trong suốt và người đó **mất khỏi ảnh** | Coi mặt nạ rỗng là thất bại và dùng khung mềm mép dự phòng |
| `resume` không bao giờ thành công | Socket đóng là máy chủ xoá người ngay, nên token còn mà chỗ đã mất. Bài unit test vẫn xanh vì nó gọi thẳng sổ đăng ký, không đi qua đường đóng socket | Giữ chỗ 25 giây (`offlineSince`), và cache `socketAdapter` theo `WeakMap` để sự kiện `close` của socket cũ không đánh dấu nhầm người vừa kết nối lại |
| Bố cục chỉ máy chủ phòng biết | Chủ phòng chọn "Dải ảnh" rồi chụp, các máy khác vẫn ghép bố cục mặc định — ảnh khác kích thước | `layout` đi kèm cả `setup` lẫn `capture`; máy chủ chuẩn hoá trước khi phát lại |
| Nút "sao chép liên kết" và nút ngôn ngữ vẫn hiện trên di động | `hidden md:inline-flex` đặt lên một nút đã có `inline-flex` trong lớp nền — hai lớp `display` cùng cấp, bên thắng do thứ tự trong tệp CSS chứ không do thứ tự viết | Bọc trong `span` để lớp `hidden` nằm trên phần tử khác; thêm nút ngôn ngữ vào menu di động vì trước đó trên điện thoại **không có cách nào đổi ngôn ngữ** |

### 4.5 Chế độ studio ảo (tách nền)

| Điều được xác nhận | Cách kiểm |
| --- | --- |
| Mô hình nạp được trong trình duyệt thật | Bài e2e chờ dòng "Model ready"; log GPU cho thấy `segmentation_postprocessor_gl` chạy |
| Ảnh ra đúng khung 2400×1500 | Đọc `naturalWidth/Height` của ảnh kết quả |
| Hai máy ra cùng nội dung | Gói đối chiếu nhiều lớp trùng, kèm hash điểm ảnh tính lại độc lập |
| Không tuyên bố hỗ trợ khi thiếu mô hình | Bài test khẳng định **không** có dòng "cannot run the studio mode" |
| **Người thật trong ảnh tĩnh** | Ảnh CC0 "Tropical portrait…" (Artem Beliaikin, Flickr) đưa qua `cutoutFrom`: `modelReady: true`, diện tích alpha ≥ 128 chiếm **2,39 %** khung 960×640, hộp người `(337,5, 389,2)–(472,5, 557,7)`, **2 486 điểm có alpha trung gian** (viền mềm thật, không phải nhị hoàn 0/1) |
| **Người thật trong video chuyển động** | Video public domain "Interview with Carrie Brockwell – 2023" (Wikimedia Commons / DVIDS): 4 khung ở giây 10/12/14/16 đều tách được, độ phủ alpha **36,6–41,7 %**, độ sáng trung bình 89–92/255 — không có khung nào rỗng |
| Đường cắt được so bằng mắt | Ảnh ghép ba khung (gốc / nền đỏ / nền xanh) được lưu tại `test-results/real-person-segmentation.png` trong lúc phản biện; chính là ảnh đã phơi bày lỗi đọc nhầm mặt nạ nền ở bảng 4.10 |

Độ phủ thấp của ảnh tĩnh không phải lỗi: người trong ảnh đứng xa, chiếm một phần nhỏ khung.
Con số có ý nghĩa là **có mặt nạ đúng chỗ người, có viền mềm và nền bị loại**, thay vì mặt
nạ phủ kín toàn khung như bản trước. Video cận cảnh cho độ phủ 36–42 %, khớp với tỉ lệ người
trong khung. Việc này **không** có nghĩa là đã đánh giá được mọi kiểu tóc/tay/quần áo — chỉ là
hai nguồn dữ liệu có người thật cụ thể đã đi qua pipeline thật.

### 4.6 Khung ngắm và sắp chỗ đứng

Khung ngắm là chỗ dễ tự lừa mình nhất: một bản xem trước "gần giống" vẫn trông ổn trong ảnh
chụp màn hình. Vì vậy nó được kiểm bằng **so sánh điểm ảnh giữa hai máy**, không bằng cảm
nhận:

| Điều được xác nhận | Cách kiểm |
| --- | --- |
| Khung ngắm thật sự được vẽ | Băm điểm ảnh canvas, đòi hỏi **nhiều hơn 3 mức sáng khác nhau** — canvas trắng trơn chỉ có một |
| Người vào sau thấy cùng bố cục | Băm canvas của chủ phòng và của người vào, đòi **hai hash trùng nhau** |
| Sắp lại chỗ thì cả hai máy đổi theo | Kéo thanh vị trí, hash trên máy chủ phòng phải **khác** hash trước đó, và hash hai máy phải **trùng nhau** sau khi đổi |
| Ảnh cuối khớp khung ngắm | Cùng một hàm dựng (`paintSceneBackdrop`, `cutoutFrom`, `drawSoftPanel`) và cùng một bảng chỗ đứng — kiểm bằng đọc mã, không bằng ảnh |

Phép so sánh này chạy **trước khi bật camera**, nên canvas chỉ có phông nền và bóng chỗ đứng:
nội dung tĩnh, băm hai lần cho ra cùng kết quả. Nếu băm khi video đang chạy thì mọi so sánh
đều vô nghĩa vì khung hình đổi liên tục.

Camera giả lập trong e2e production **vẫn** đi qua nhánh dự phòng (mô hình không thấy người
trong hình tròn xanh). Nhánh cắt nền thật nay được kiểm riêng bằng ảnh/video người thật ở
mục 4.5. Hai nhánh vì thế đều có bài chạy, không còn khoảng trống "chỉ nhánh dự phòng".

**Chưa kiểm chứng:** chất lượng đường cắt trên tóc bay, ngón tay che mặt, quần áo sẫm trên
nền tối và ánh sáng yếu — hai nguồn thử ở mục 4.5 không bao phủ hết các trường hợp đó.

### 4.7 Tách nền chất lượng cao và phối sáng

Mô hình tách nền trả mặt nạ **256×256**. Phóng thẳng mặt nạ đó lên một người cao 1417 px
trong tấm ảnh cuối là phóng hơn **năm lần**: mép người thành một dải mờ rộng, tóc mất sợi,
và màu phòng cũ còn sót lại thành quầng quanh đầu. Đây là lý do phổ biến nhất khiến ảnh ghép
trông như hình dán, và là thứ được xử lý trong lượt này.

Ba bước, không bước nào sinh tạo nội dung:

1. **Lọc dẫn** (guided filter — He, Sun & Tang, 2010). Mặt nạ thô được nâng lên độ phân giải
   đích rồi lọc lại với **chính ảnh người** làm ảnh dẫn, nên alpha bám theo cạnh thật của tóc
   và vai thay vì theo lưới 256 px.
2. **Khử nhiễm màu biên.** Điểm bán trong suốt vốn là hỗn hợp màu người và màu phòng. Màu
   vùng chắc chắn được loang dần ra dải biên, thay cho màu hỗn hợp — đây là bước xoá quầng.
3. **Phối sáng** (`harmonize.ts`). Đo tông riêng của từng người rồi kéo về đích của bối cảnh:
   phơi sáng, cân bằng trắng, tương phản, cộng gradient sáng trên→dưới và một lượng nhỏ màu
   ánh sáng bối cảnh. Có thanh trượt **0–100 %** trong phòng, 0 là tắt hẳn.

Bản cũ được dựng lại ngay trong bài kiểm thử (`e2e-dev/matting-harness.ts`) để làm mẫu đối
chứng, nên con số dưới đây là so sánh thật giữa hai cách làm trên **cùng một vùng ảnh**, không
phải so với một ngưỡng tự đặt.

| Nguồn | Ra | Độ sắc mép (p95 \|∇α\|) | Quầng màu biên | Điểm trong dải biên |
| --- | --- | --- | --- | --- |
| Ảnh CC0, vùng người 231×280 | 825×1000 | 0,381 → **0,467** (+23 %) | 43,6 → **8,4** (−81 %) | 23 753 → 21 084 (−11 %) |
| Khung video 14 s, nguồn 1544×1080 | 1430×1000 | 0,263 → **0,365** (+39 %) | 21,9 → **4,3** (−81 %) | 27 170 → 19 075 (−30 %) |

Đọc bảng này cho đúng:

- **Quầng màu giảm 81 %** ở cả hai nguồn. Đây là cải thiện nhìn thấy rõ nhất: viền tóc không
  còn ánh trắng/xám của tường phòng cũ.
- **Dải biên hẹp lại 11–30 %** với cùng một đoạn chuyển tiếp alpha: chuyển tiếp bị nén vào ít
  điểm hơn, tức là mép sắc hơn.
- **Trung bình \|∇α\| gần như không đổi** (0,235 → 0,242 và 0,153 → 0,151). Con số này bị pha
  loãng bởi hàng nghìn điểm alpha rất thấp quanh sợi tóc, nên nó **không** phải thước đo độ
  sắc; phân vị 95 mới mô tả đúng lõi của mép. Báo cáo giữ cả hai để không chọn con số đẹp.
- **Độ phủ alpha không đổi** (0,2324 so với 0,2332 và 0,4580 so với 0,4582): bước tinh chỉnh
  không ăn vào thân người.

Ảnh ghép bốn ô (gốc / cũ trên nền xanh / mới trên nền xanh / mới trên nền tím) được lưu tại
`test-results/matting-photo.png` và `test-results/matting-video.png`. Nhìn trực tiếp hai ảnh
này là cách đánh giá chính; bảng số chỉ để kiểm chứng lại điều mắt thấy.

**Phối sáng đo được gì.** Cùng một mảnh cắt từ khung video, đặt lên bối cảnh `seamless`
(tường `#2a2622`), đo độ sáng trung bình trên chính vùng người:

| Mức phối sáng | Độ sáng trung bình của người |
| --- | --- |
| 0 % (giữ nguyên máy) | 0,3313 |
| 70 % | 0,2862 |

Đích tính theo độ sáng tường của bối cảnh là 0,285 — mức 70 % đưa người về đúng đích đó. Ảnh
ghép hai ô nằm ở `test-results/harmonize-scene.png`. Nhìn bằng mắt: màu da và tương phản khuôn
mặt giữ nguyên, không có quầng màu ở mép tóc; khác biệt là tông tối và ấm hơn, khớp với phông.
Đây là **một** người trên **một** bối cảnh, không phải bằng chứng cho cảnh nhóm đông người.

**Người bị cắt khỏi khung.** `Cutout.touchesEdge` ghi lại silhouette có chạm mép khung nguồn
hay không. Nếu chân ai đó nằm ngoài khung, đặt họ lên đường sàn sẽ ra một thân người cụt —
không có cách nào dựng lại phần cơ thể không được ghi. Vì vậy khung ngắm hiện một dòng cảnh
báo có tên người đó ("lùi lại một chút hoặc hạ camera"), thay vì lặng lẽ ghép ra ảnh sai. Quy
tắc nhận biết có unit test (`edgeContact`), nhưng **chưa** có bài e2e dùng camera thật có
người bị cắt chân — camera giả lập của Chromium không có người.

**Chi phí (một người, đo trong Chromium headless trên máy phát triển):**

| Cấp | Kích thước | Trung vị |
| --- | --- | --- |
| Khung ngắm | 525 px | **288 ms** (trong đó 115 ms là mô hình) |
| Ảnh cuối | 1417 px | **1706 ms** (lần đầu), 1100 ms sau khi mô hình đã nóng |

Khung ngắm vì thế **chậm lại** so với trước: vòng tách nền tự giãn nhịp, nên với 5 người
silhouette được cập nhật khoảng mỗi 2,5–3 giây thay vì 1,5–2 giây. Bản vẽ vẫn 30 hình/giây
trên mảnh đã cắt; chỉ nhịp cắt lại chậm hơn. Số đo này là trên Chromium headless (WebGL chạy
bằng phần mềm); máy có GPU thật sẽ nhanh hơn, nhưng **chưa đo trên thiết bị thật**.

**Điều phương pháp này không làm được:**

- Không phải alpha matting đầy đủ. Vùng **thật sự** bán trong suốt (khăn voan, kính, tóc mảnh
  trước nguồn sáng mạnh) chỉ được xấp xỉ bằng alpha mô hình + lọc dẫn, không được giải bằng
  mô hình màu Foreground/Background như Closed-Form Matting.
- Ảnh dẫn chỉ dùng **độ sáng**, không dùng màu. Tóc đỏ trên nền xanh lá cùng độ sáng sẽ không
  được bám đúng; trường hợp này chưa có ca thử.
- Phối sáng là phép quang trắc (nhân/cộng trên điểm ảnh), **không** phải relighting bằng mô
  hình. Hướng sáng chỉ là gradient trên→dưới, không dựng lại được nguồn sáng lệch bên.
- Không có bước nào thay đổi hình học khuôn mặt, không làm mịn da, không sinh chi tiết.

### 4.8 Hai người, hai nguồn sáng khác nhau

Bài đo trên trả lời được "một người có khớp với phông không". Câu hỏi quyết định của sản phẩm
là câu khác: **hai người ở hai căn phòng khác nhau, sau khi ghép, có đọc ra cùng một chỗ
không.** Bài đo thứ hai dùng hai người thật, hai điều kiện sáng thật:

- Ảnh CC0 ngoài trời — nắng ấm, tương phản cao, toàn thân (vùng người 231×280 px).
- Khung hình phỏng vấn trong nhà — đèn phẳng, tông lạnh hơn, chỉ đầu–ngực.

Bối cảnh `seamless` (tường `#2a2622`), đích độ sáng suy ra từ tường là **0,285**. Đo độ sáng
và nhiệt độ màu (đỏ − xanh dương) trên chính vùng chắc chắn là người, bằng đúng hàm
`measureSubject` mà sản phẩm dùng để lập kế hoạch hiệu chỉnh:

| | Ngoài trời | Trong nhà | Chênh lệch |
| --- | --- | --- | --- |
| Độ sáng, 0 % | 0,521 | 0,330 | 0,190 |
| Độ sáng, 70 % | **0,336** | **0,286** | **0,050** (−74 %) |
| Nhiệt độ màu, 0 % | −0,008 | +0,131 | 0,139 |
| Nhiệt độ màu, 70 % | +0,022 | +0,112 | **0,091** (−35 %) |

Đọc bảng này cho đúng, gồm cả phần không đạt:

- Người trong nhà về **đúng đích** (0,286 so với 0,285). Người ngoài trời dừng ở **0,336**,
  còn sáng hơn đích 0,051. Nguyên nhân là hệ số phơi sáng bị chặn dưới 0,45: để về đúng 0,285
  thì cần hệ số thấp hơn nữa, và nới tiếp sẽ ép vùng tối của chủ thể về đen tuyền. Đây là
  **giới hạn thật**, không phải sai số làm tròn.
- Chênh lệch giữa hai người **giảm 74 %** nhưng **không về 0**. Ảnh vẫn cho thấy một người
  sáng hơn người kia — mức 70 % chưa đủ để hai người đọc ra hoàn toàn cùng một chỗ trong ca
  lệch cực đoan này.
- Con số này **tốt lên trong lượt ảnh nhóm**: bản trước (chặn dưới 0,7) cho người ngoài trời
  0,386 và chênh lệch 0,101; nay chặn dưới 0,45 nên họ về 0,336 và chênh lệch còn 0,050. Đây
  là ví dụ của việc nới một ràng buộc có **đo lại** chứ không phải đổi cho vừa mắt.
- Phép hiệu chỉnh **bám theo bối cảnh**, không phải một bộ lọc cố định: cùng hai người đó, trên
  phông sáng `paper` (tường `#d8d2c4`, đích 0,487) độ sáng trung bình là 0,476; trên phông tối
  là 0,311. Nếu hai số này bằng nhau thì đó chỉ là một bộ lọc trá hình.

Lưới ánh sáng (mỗi hàng một mức, mỗi cột một người) nằm ở `test-results/light-consistency.png`
và `test-results/light-consistency-paper.png`. Bài đo là `e2e-dev/group-realism.spec.ts`, dùng
`e2e-dev/group-harness.ts`; cả hai nguồn và cách dựng khung đều nằm trong bài, nên chạy lại
bằng `npx playwright test --config playwright.dev.config.ts group-realism` là ra đúng bộ số trên.

**Vì sao không có ảnh nhóm ở đây.** Hai nguồn này không dựng được một ảnh nhóm trung thực: một
bên toàn thân trong 231×280 px, bên kia cận mặt 1080p — chênh nhau quá xa về độ phân giải để
một tấm ảnh nhóm đọc ra tự nhiên. Ảnh nhóm thật được dựng ở **mục 4.11.2** bằng ba nguồn khác,
có kiểm tra cỡ đầu và chặn theo giải phẫu. Trường hợp "nguồn bị cắt ở ba mép" vẫn được lưu ở
`test-results/group-clipped-source.png` làm bằng chứng cho cơ chế chặn.

**Một nghi ngờ đã được đo và bác bỏ.** Trong lưới ánh sáng có một vệt sáng dạng chữ nhật quanh
người trong nhà, trông như alpha tồn dư phủ kín khung. Đo trực tiếp thì: vẽ mảnh cắt lên nền
**không làm đổi một byte** nào ở các điểm ngoài silhouette, alpha ngoài vùng người bằng 0, và
bước màu lớn nhất của gradient nền là 8 px. Vệt đó là **dải màu của gradient nền** bị phóng đại
khi thu nhỏ ảnh, không phải lỗi tách nền. Ghi lại đây để lần sau không ai "sửa" một lỗi không
tồn tại.

**Giới hạn của bài đo này:** hai người, không phải 2–5 người trong một cuộc gọi thật; nguồn thứ
hai là khung hình tĩnh, không phải webcam trực tiếp; kết luận thẩm mỹ vẫn do mắt người đưa ra.
Bài kiểm chứng cuối cùng vẫn nằm ở mục 9.

### 4.9 Một lỗi cũ được phát hiện khi làm khung ngắm

Khi thêm `layout` vào lệnh chụp, lộ ra một lỗi có từ trước: **chủ phòng chọn bố cục nào thì
chỉ máy chủ phòng biết**. Lệnh `capture` chỉ mang `mode` và `scene`, nên nếu chủ phòng chọn
"Dải ảnh" rồi chụp, các máy khác vẫn ghép theo bố cục mặc định — ảnh khác kích thước, và chỉ
phát hiện được nhờ dòng đối chiếu hash *sau khi* đã chụp. Nay `layout` đi kèm cả `setup` (để
thấy trước) lẫn `capture` (để có thẩm quyền).

### 4.10 Lỗi mới phát hiện khi đưa người thật và codec thật vào kiểm chứng

| Lỗi | Triệu chứng | Cách sửa |
| --- | --- | --- |
| Đọc nhầm mặt nạ nền của MediaPipe | Ảnh vẫn có người, nhưng phong cảnh/dụng cụ trong phòng không bị cắt — trông như "tách nền có vẻ được" | `selfie_segmenter` trả mask 0 = nền, 1 = người; đọc chỉ số 1 khi có hai lớp. Phát hiện nhờ ảnh người thật trên nền có cây cối, không phải camera giả lập |
| Mặt nạ Threshold cứng 0,5 + làm mờ toàn khung | Tóc và mép tay bị gặm, vùng sáng yếu lệch màu | Ngưỡng Otsu, dọn nhiễu median, viền mềm theo độ tin cậy; giữ màu gốc ngay cả ở vùng viền mờ |
| Thiếu khung thì chỉ báo lệch | Một máy rớt mạng giữa lúc chụp làm ô trắng và ảnh hai máy khác nhau | `recovery.ts`: lấy khung cùng người ở lần gần nhất, nếu không có thì ô có tên — không bịa khuôn mặt; báo cáo số khung phục hồi trong `verification` |
| Chuyển tiếp khung gán nhầm chủ | Khung của người đã rớt mạng do người khác chuyển tiếp bị ghi tên người gửi | `FrameMeta.ownerId` đi riêng với `transferId`, bên nhận dùng `ownerId` |
| Boomerang lặp đầu chuỗi | Chuỗi 3 ảnh cho ra `0,1,2,0` thay vì `0,1,2,1` | Sửa công thức ngoặt; có unit test chặn regression |
| GIF LZW đổi độ dài mã sai một mã | Bộ giải mã độc lập báo `invalid code 270`, ảnh động không đọc được | Encoder tăng ở `nextCode ≥ 2^size`; decoder GIF dùng early change (`next ≥ 2^size − 1`). Đã đối chiếu bằng ImageDecoder của Chromium |
| Đếm khung GIF nhầm byte điều khiển | Đọc LZW min-code-size như độ dài khối, đếm 1 thay vì 3 | Nhảy đúng marker + descriptor + min-code-size |
| Video 4 khung đơn sắc bị từ chối | `encodeVideo` trả `null` dù WebM 379 byte giải mã được | Bỏ ngưỡng 1 KB tuỳ tiện; kiểm chứng bằng thẻ `<video>` trong bài e2e-dev |
| Banner "bản mới đã sẵn sàng" ngay lần cài SW | `clients.claim()` phát `controllerchange` bị hiểu là vừa cập nhật | Chỉ báo `updateReady` sau khi người dùng thực sự bấm nút cập nhật |

---

### 4.11 Ảnh nhóm 2–5 người: sửa gốc hình học, không sửa ở bước vẽ

Phần này ghi lại lượt làm việc tập trung vào **một** mục tiêu: ảnh nhóm của 2–5 người ở nhiều
máy khác nhau phải trông như đứng cạnh nhau thật. Mọi thay đổi dưới đây đều có số đo kèm
theo, và mọi thứ đã thử mà **không** hiệu quả đều được giữ lại làm kết quả âm tính.

#### 4.11.1 Nguyên nhân gốc của "cái đầu khổng lồ"

Bộ ghép cũ chuẩn hoá mọi người theo **chiều cao silhouette nhìn thấy**. Người ngồi sát
webcam chỉ có đầu và ngực trong khung, silhouette thấp, nên bị phóng lên cho "bằng" người
đứng xa. Đó là lỗi hình học, không phải lỗi thẩm mỹ — không sửa được ở bước vẽ.

Đo trên cặp nguồn thật (`coffee` phủ 0,58 và `interview` phủ 0,145): phép chuẩn hoá cũ sẽ
phóng người thứ hai lên **4,00×** so với người thứ nhất. Con số này nay là một bài kiểm
chặn regression (`legacyHeadRatio`).

Cách sửa: chuẩn hoá theo **chiều cao đầu**, không theo silhouette. Hai người đứng cạnh nhau
có đầu xấp xỉ bằng nhau, bất kể camera ghi được bao nhiêu thân. Kèm theo ba hệ quả:

| Quy tắc | Vì sao |
| --- | --- |
| Khung nhóm = khung **chặt nhất** trong các thành viên | Nhóm chỉ được cắt bớt thân của người toàn thân (phần bị cắt vẫn nằm trong ảnh gốc), không bao giờ được kéo dài người cận mặt — kéo dài là phải bịa cơ thể |
| Mọi người vẽ từ **cùng một hàng đỉnh đầu** và cùng hàng cắt | Vai và ngực thẳng hàng dù mỗi người ở một khung khác nhau |
| Ngưỡng chặn theo giải phẫu: phủ < 0,19 thì **không chụp** | Vai xuất hiện ở ~1,4 lần chiều cao đầu tính từ đỉnh; thân người cao 7,4 lần đầu, nên dưới 1,4/7,4 ≈ 0,19 thì trong khung **không có vai**. Không có vai thì không thể đứng cạnh nhau |

#### 4.11.2 Kết quả đo được trên ba nguồn người thật

Ba ảnh CC0 khác nhau về giới tính, tóc, quần áo, ánh sáng, góc máy **và khung hình**:

| Nguồn | Khung | Phủ cơ thể | Đầu đo được (nguồn) |
| --- | --- | --- | --- |
| `street` — nam, áo khoác tối, chợ ngoài trời, nắng lạnh | bán thân | 0,723 | 358 px |
| `coffee` — nữ, váy hoa văn, tường trát, nắng ấm chiều ngang | bán thân | 0,580 | 460 px |
| `seated` — nam, tóc dreadlock, phông cửa cuốn, chỉ tới ngực | cận | 0,229 | 626 px |

Kết quả: khung chung `closeup` (0,229), **cả ba đầu vẽ ra đúng 492,9 px**, không ai bị chặn,
không ai bị cắt bởi mép khung. Ảnh lưu tại `test-results/group-real-3.png` (2400×979).

Bài kiểm cặp đôi (`coffee` + `interview`) cho ra hai đầu 1090,6 px và **1 chặn** đúng loại
(`tooTight`). Ảnh vẫn được lưu ở `test-results/group-real-2.png` để thấy **vì sao** nó bị chặn:
hai cái đầu quá lớn dính vào nhau, không có vai, thân người thứ nhất bị cắt cụt — đúng thứ mà
một bức ảnh nhóm không được phép trông như. Nguồn cận mặt không đủ dữ liệu, và sản phẩm **nói
ra** thay vì ghép bừa rồi cảnh báo suông.

#### 4.11.3 Cắt khung theo nội dung

Nhóm đông người bị giới hạn **bề rộng**: ba người vai kề vai trong khung 2400 px thì vùng
cơ thể nhìn thấy chỉ cao 836 px trong khung cao 1500 px. Đo được: bề rộng nhóm 2256 px
(94 % khung), đầu 493 px, thân nhìn thấy 836 px — tỉ lệ khung cần là 2,7:1, còn khung có
là 1,6:1.

Bản đầu canh đáy khung và chặn đỉnh đầu ở 0,3 chiều cao, nên phần thiếu biến thành **một
dải nền trống 214 px dưới chân**: ba người lơ lửng, thân tan dần vào nền. Đó là hình ảnh
đã thấy và đã bỏ.

Nay đáy vùng nhìn thấy rơi **ngoài** mép dưới ảnh (hàng 1530 so với khung 1500) — thân bị
cắt ngang đúng như ảnh chụp thật — và khung vẽ được **cắt theo nội dung**: 2400×1500 →
**2400×979**, tỉ lệ 2,45:1. Không cắt vào tóc: luôn chừa 0,35 chiều cao đầu phía trên đỉnh.

Khung ngắm giữ nguyên khung gốc và không cắt. Phép cắt chỉ bỏ nền không có ai, nên vị trí và
cỡ của từng người trong khung ngắm giống hệt ảnh nhận được; khung ngắm chỉ lộ thêm một dải
nền phía trên. Đổi lại nó không phải chịu thêm một phép biến đổi tỉ lệ nào.

#### 4.11.4 Phối sáng làm cháy mặt — lỗi thật, đo được

Đo độ sáng vùng mặt của người mặc áo khoác tối trong ảnh ghép thật:

| Mức hiệu chỉnh | Độ sáng mặt (trung bình) | Điểm sáng nhất |
| --- | --- | --- |
| 0 (tắt) | 124,9 | 215 |
| 0,5 | 166,8 (+34 %) | **255 — cháy** |
| 1,0 | 191,4 (+53 %) | **255 — cháy** |

Nguyên nhân: phơi sáng tính trên **trung bình cả silhouette**, mà trung bình đó bị **bộ quần
áo** chi phối. Người này có trung bình 0,25 trong khi mặt sáng 0,49, nên bộ hiệu chỉnh tưởng
anh ta thiếu sáng và đẩy lên 32 % để cái áo khớp với tường — mặt cháy trắng, mất chi tiết da.
Đây đúng là điều mục §5 của đề bài cảnh báo: kéo độ sáng trung bình về một giá trị **không**
phải là làm ảnh tự nhiên.

Cách sửa: thêm **trần điểm sáng**. Kế hoạch hiệu chỉnh được chiếu trên chính điểm sáng nhất
của người đó (phân vị 99), tính cả độ dốc sáng trên→dưới và pha màu — tức là tính **kết quả
cuối**, không tính từng bước. Nếu điểm sáng vượt 0,96 thì cả kế hoạch được nội suy tuyến
tính về phía "không làm gì", giữ nguyên hướng chỉnh (sáng/tối, ấm/lạnh) và chỉ giảm biên độ.

Sau khi sửa: mặt 124,9 → **138,0 (+10,5 %)**, điểm sáng nhất **239 — không cháy**.

Bài kiểm `harmonize.test.ts` khoá lại cả hai điều, và đã được xác nhận **có tác dụng**: tắt
trần điểm sáng đi thì bài kiểm hỏng (255 so với ngưỡng 245; hệ số 1,49 so với ngưỡng 1,3).

#### 4.11.5 Ba cách đã thử và đã bỏ — kết quả âm tính

Giữ lại vì chúng là bằng chứng, không phải vì chúng hữu ích.

**(a) Chặn chiều cao đầu bằng bề rộng vai.** Vai không bị tóc và mũ thổi phồng, nên tưởng
là mốc hiệu chỉnh tốt. Đo lại: chỉ hạ được đầu của nguồn tóc dreadlock từ 860 → 792 px
(8 %) trong khi sai số thật là 46 %, và nguồn `coffee` rơi đúng vào ngưỡng (tỉ lệ vai/đầu
1,58 so với ngưỡng 1,45) — nghĩa là một người vai hẹp thật sẽ bị **hạ cỡ sai**. Một heuristic
vừa yếu vừa dễ bắt nhầm thì tệ hơn không có. Đã bỏ.

**(b) Tìm cổ bằng cực tiểu cục bộ trong cửa sổ.** Cách cũ đòi bề rộng giảm **đơn điệu** từ
đỉnh đầu, nên tóc xoăn/dreadlock (tạo nhiều gợn) làm nó thất bại và rơi về `peakWidth × 1,3`
— lấy bề rộng **cả mảng tóc** làm bề rộng đầu. Cửa sổ mới suy từ bề rộng đầu để tìm hàng
hẹp nhất. Đo lại: **làm sai thêm** (đầu `street` 190 → 202 px, `coffee` 240 → 271 px, tức
phóng đại 6–13 %) mà vẫn không cứu được ca dreadlock, vì cửa sổ ấy cũng bị chính bề rộng
tóc thổi phồng. Đã bỏ.

**(c) Dò mặt bằng MediaPipe BlazeFace để lấy mốc tỉ lệ.** Lần thử trước bị bỏ vì kết quả vô
lý (hộp 335×190, rộng hơn cao — mặt người không có hình đó). Lần này in **số thô** và chạy
**hai lần** trên cùng ảnh:

| Nguồn | Số hộp | Độ tin cậy | Nhận xét |
| --- | --- | --- | --- |
| `seated` | 1 (282×282) | 0,94 | Đúng, **y hệt** giữa hai lần chạy, co giãn đúng khi thu nhỏ ảnh |
| `street` | 2 | 0,616 và **0,408** | Hộp đúng, cộng **một hộp báo nhầm trên nền** |
| `coffee` | 1 | 0,448 | Dưới ngưỡng an toàn |
| `strawhat` | **0** | — | **Bỏ sót hoàn toàn** |

Mô hình chạy đúng và lặp lại được — lỗi lần trước là ở phía đọc kết quả, không phải ở mô
hình. Nhưng nó **bỏ sót 1/4** ảnh mẫu, có **báo nhầm**, và trả hộp **hình vuông** (cho cỡ
*mặt*, không cho chiều cao đầu). Vì vậy nó không thể là mốc tỉ lệ duy nhất cho cả nhóm: nếu
người này lấy mốc từ hộp mặt còn người kia lấy từ silhouette thì hai người bị đo bằng hai
thước khác nhau, và tỉ lệ **tương đối** trong cùng một tấm ảnh — thứ mắt đánh giá mạnh
nhất — sẽ sai hơn là dùng một thước chung dù thước đó có thiên lệch. Đã bỏ; mô hình không
được đóng gói cùng sản phẩm. Cách chạy lại ghi ở đầu `e2e-dev/face-probe.spec.ts`.

#### 4.11.6 Giới hạn còn lại của phép đo đầu — nói thẳng

Đầu đo từ silhouette là **đầu + tóc + mũ**, không phải hộp sọ. Đo trên ảnh thật:

| Nguồn | Đầu đo được | Hộp sọ thật (ước lượng bằng mắt) | Sai số |
| --- | --- | --- | --- |
| `street` (mũ phớt) | 165 px | ~135 px | +22 % |
| `seated` (dreadlock) | 442 px | ~280 px | **+58 %** |

Hệ quả: người đội mũ rộng hoặc tóc phủ vai bị vẽ **nhỏ hơn** người tóc ngắn, vì "cùng chiều
cao đầu" được hiểu là cùng chiều cao **mái tóc**. Trong ảnh nhóm ba người ở mục 4.11.2, mặt
người phụ nữ đọc ra lớn hơn mặt hai người kia đúng vì lý do này. Ba cách sửa đã thử đều
không đạt (mục 4.11.5); cách đúng là mốc từ mô hình mặt, và mô hình hiện có chưa đủ tin cậy
để làm mốc **chung** cho cả nhóm. Đây là giới hạn **đã biết, đã đo**, không phải "đã hoàn
thiện".

---

## 5. Đa ngôn ngữ — kiểm chứng

| Điều được xác nhận | Cách kiểm |
| --- | --- |
| Mặc định là tiếng Việt bất kể ngôn ngữ trình duyệt | Context có `locale: 'en-US'` vẫn thấy `<html lang="vi">` và chữ Việt |
| Chuyển ngôn ngữ không tải lại trang | Đặt `window.__alive = true` trước khi bấm, sau khi bấm vẫn còn |
| Ghi nhớ lựa chọn | Chọn `en` → `reload()` → vẫn là `en` → đổi lại `vi` được |
| Không mất trạng thái camera | Ghi lại `video.srcObject` (qua id) trước và sau khi đổi ngôn ngữ — không đổi |
| Không tràn ngang ở cả hai ngôn ngữ | Đo `scrollWidth - clientWidth` trên 5 route × 2 ngôn ngữ, đều bằng 0 |
| Nút chuyển ngôn ngữ đúng ngữ nghĩa | `aria-pressed` phản ánh ngôn ngữ đang dùng; nhãn truy cập chứa chữ hiển thị |
| Từ điển không lệch | Unit test so sánh tập khoá `vi` ↔ `en`: 404 khoá, khớp 1 : 1, không khoá thừa/thiếu |

Định dạng ngày, số và số nhiều dùng `Intl.*` với locale tương ứng, nên `1 layout` /
`2 layouts` và `1 bố cục` / `2 bố cục` đều đúng.

---

## 6. Thiết kế lại hệ thống thị giác

Đợt này thay toàn bộ bảng màu, bộ font và cách dựng giao diện. Đây là bản ghi những gì đã
kiểm chứng, không phải bản mô tả ý tưởng.

### 6.1 Lỗi thật phát hiện khi kiểm toán

| Lỗi | Bằng chứng | Cách sửa |
| --- | --- | --- |
| **Font tiêu đề thiếu glyph tiếng Việt** | `scripts/font-probe.mjs` đo bề rộng glyph: Instrument Serif thiếu 7/8 ký tự thử (`ữ ộ ạ Đ ă ệ Ư`), IBM Plex Mono thiếu 6/8 — trình duyệt lặng lẽ thay bằng font hệ thống, nên tiêu đề tiếng Việt trộn hai bộ chữ trên cùng một dòng | Đổi sang Fraunces (display) và Roboto Mono (technical); đo lại: 0/8 thiếu |
| **`text-ink-3` trên nền `sand` chỉ đạt 4,46 : 1** | Bài axe-core trên trang chủ báo 12 nút vi phạm `color-contrast` (serious) ở nhãn metadata thư viện khung | Tối `ink-3` từ `#7A6553` xuống `#6F5A48` (5,27 : 1 trên `sand`, 5,89 : 1 trên `paper`); thêm ba cặp `sand` vào `palette-check` để lần sau script chặn |
| **Nút "Chụp nhóm" trông như ô xám chết** | `disabled:opacity-40` trên nền `paper` đặt trên nền tối cho ra một khối xám không đọc được | Trạng thái tắt đổi hẳn sang dạng viền mờ thay vì làm mờ cả khối |
| **Bảng trống studio che mất tác phẩm** | Ảnh chụp màn hình: thẻ "Bố cục này đang trống" nằm giữa canvas, phủ lên hai khung ảnh | Đưa bảng vào luồng bố cục, neo đáy, canvas co lại nhường chỗ |
| **Ô nhập bị Chrome tô nền vàng nhạt** | Ảnh chụp sảnh nhóm: hai ô nhập sáng trắng trên nền tối | Phủ lại bằng `box-shadow` bên trong cho `:-webkit-autofill`, tách riêng cho nền sáng/tối |
| **Hai nút chuyển ngôn ngữ trùng nhau trong menu di động** | Đọc mã: khối "Ngôn ngữ" xuất hiện hai lần | Xoá khối thứ hai; khoá từ điển `nav.language` thành thừa và bị test `i18n.test.ts` chặn — đã xoá khỏi cả hai ngôn ngữ |

### 6.2 Số liệu trước / sau

| Chỉ số | Trước | Sau |
| --- | --- | --- |
| Mã màu viết trực tiếp trong `src/ui` + `src/pages` | 18 chỗ | **0** (còn lại chỉ là bảng màu nội dung ảnh do người dùng chọn) |
| Cỡ chữ viết tay `text-[Npx]` | 10 cỡ khác nhau (8–15 px), 137 chỗ | **0** — gom về 6 bậc token |
| Token màu | 10, trong đó 3 token không dùng | 22 token theo vai trò, không token chết |
| Font thiếu glyph tiếng Việt | 2/3 font | **0/3** |
| Cặp màu được đo tương phản | 7 (thủ công) | **22** (`scripts/palette-check.mjs`, chặn nếu trượt) |
| Dung lượng font cho `vi` + `en` | 0 (font hệ thống dự phòng) | 180 KiB, precache sau lần đầu |

### 6.3 Hệ thống mới

Hai thế giới màu — giấy (`paper #FAF3E7`) cho khu vực đọc, phòng tối (`night #17110E`) cho khu
vực chụp — nối bằng ba dải chuyển màu khai báo một lần trong `theme.css`. Chi tiết đầy đủ ở
`docs/DESIGN-SYSTEM.md`.

Điểm đáng ghi lại vì nó là quyết định, không phải sở thích:

- **Màu nhấn có hai bản.** `#BE4426` chỉ đạt 3,6 : 1 trên nền tối — không đủ cho chữ nhỏ. Nền
  tối dùng `#E87652` (6,36 : 1). Trước đây chỉ có một màu và nó trượt ngưỡng ở khoảng một nửa
  số chỗ sử dụng.
- **Sảnh nhóm chuyển sang nền giấy.** Người dùng đang mời nhau, chưa nhìn vào ống kính; khi vào
  phòng mới chuyển sang phòng tối. Đây là chỗ duy nhất trong sản phẩm đi từ sáng sang tối ngay
  trong một tính năng.
- **Bản in là hình mẫu của hình khối.** Bo góc 3 px cho bản in và nút, 6 px cho thẻ và hộp
  thoại; không bo tròn mọi thứ.

### 6.4 Kiểm chứng thị giác

- `scripts/visual-audit.mjs`: 5 route × 3 kích thước × 2 ngôn ngữ = 30 ảnh cho mỗi lượt, chụp
  sau khi cuộn hết trang (nếu không, hiệu ứng hiện dần sẽ khiến ảnh chụp trông như bố cục trống
  — chính lỗi này đã xảy ra ở lượt chụp đầu).
- `scripts/landing-sections.mjs`, `scripts/studio-shot.mjs`, `scripts/room-shot.mjs`: chụp từng
  khối ở cỡ đọc được, gồm cả phòng nhóm thật (tạo phòng qua giao diện) và hộp thoại xuất ảnh.
- axe-core: 5 màn hình, 0 vi phạm serious/critical (bài sảnh nhóm được thêm trong đợt này).
- Ảnh chụp được đọc lại bằng mắt từng lượt; các lỗi ở mục 6.1 đều phát hiện từ đó.

### 6.5 Chưa kiểm chứng

- **Chưa xem trên thiết bị thật.** Mọi ảnh chụp đều từ Chromium trên một máy. Màu kem ấm có thể
  ngả vàng hơn trên màn hình không hiệu chỉnh; chưa đo bằng máy đo màu.
- **Chưa có người dùng thật thử.** Không có dữ liệu về việc bảng màu mới có thật sự khiến người
  ta muốn chụp ảnh hơn hay không — đó là giả thuyết thiết kế, không phải kết quả đo.
- **Chưa kiểm tra ở chế độ tương phản cao của hệ điều hành** (Windows High Contrast) và chưa
  kiểm với trình đọc màn hình thật.

---

## 7. Hiệu năng (số đo thực)

### Kích thước gói (production build)

| Tệp | Thô (KiB) | Gzip (KiB) |
| --- | --- | --- |
| `index.js` (ứng dụng, gồm PWA + Motion + matting/harmonize/framing/arrange) | 552,9 | 167,2 |
| `react.js` (vendor) | 49,5 | 17,6 |
| `index.css` | 77,0 | 13,8 |
| `vision_bundle.js` (chỉ tải khi dùng studio) | 150,8 | 44,9 |
| `index.html` | 1,3 | 0,7 |

Lượt này thêm `framing.ts` + `arrange.ts` + trần điểm sáng: **+8,0 KiB thô / +3,1 KiB gzip**
so với lượt trước. Mô hình dò mặt đã thử nghiệm **không** được đóng gói (229,7 KiB), vì nó
không có đường dùng nào trong `src/`.

Font self-host (chỉ tải subset thật sự dùng — `latin` + `vietnamese`, `latin-ext` chỉ tải khi
gặp ký tự trong dải đó):

| Tệp | Thô (KiB) |
| --- | --- |
| `fraunces-latin-soft-normal` + `-italic` | 136,9 |
| `fraunces-vietnamese-soft-normal` + `-italic` | 39,0 |
| `inter-latin-wght` + `inter-vietnamese-wght` | 58,0 |
| `roboto-mono-latin-400/500` | 25,2 |

Bản `full` của Fraunces (đủ bốn trục `opsz/wght/SOFT/WONK`) nặng gần gấp đôi bản `soft`
(đủ `wght/SOFT`) mà khác biệt thị giác gần như không thấy ở cỡ tiêu đề — nên chỉ dùng `soft`.
Toàn bộ font nằm trong precache của service worker sau lần tải đầu.

Đơn vị là **KiB** (1 KiB = 1024 byte), quy đổi từ số kB thập phân mà Vite in ra
(`557,93 kB` → `544,9 KiB`) — hai đơn vị này lệch nhau khoảng 2,4 % và đã từng gây ra một
bảng số sai trong bản báo cáo trước.

**Chế độ studio ảo không làm nặng gói chính.** Bộ chạy MediaPipe được tách thành chunk riêng
(`vision_bundle`) và chỉ tải khi người dùng chọn studio; mô hình tách nền là một tệp 250 kB.
Tổng chi phí cho lần dùng studio đầu tiên khoảng **15,3 MB** (14,9 MB là WebAssembly của bộ
chạy), sau đó trình duyệt cache lại.

Gói chính tăng khoảng **26,8 KiB thô / 8,3 KiB gzip** so với bản trước khi có studio. Phần
tăng đến từ điều phối PWA/offline, phục hồi khung, Motion engine/UI và đối chiếu ngữ nghĩa —
**không** phải từ mô hình tách nền.

Đánh đổi này là có chủ đích: người chỉ chụp một mình không phải tải 15 MB mô hình không cần
thiết; Motion cũng không thêm dependency — GIF LZW và bộ đếm khung được viết trong dự án,
video dùng `MediaRecorder` sẵn của trình duyệt.

Font được tách theo subset với `unicode-range`, nên trình duyệt chỉ tải subset cần dùng
(latin + latin-ext + vietnamese ≈ 160 kB).

### Chi phí cắt nền (đo trong Chromium headless, một người)

Đo riêng từng công đoạn ở cỡ khung ngắm (700×525, một người):

| Công đoạn | Trung vị |
| --- | --- |
| Mô hình tách nền (256 px) | 115 ms |
| Nội suy + lọc dẫn | 67 ms |
| Khử nhiễm màu biên (3 lượt) | 35 ms |
| `getImageData` + dựng ảnh dẫn | 6 ms |
| **Tổng `cutoutFrom` (525 px)** | **288 ms** |

Ở cỡ ảnh cuối chỉ đo được **tổng**, không tách lẻ: **1706 ms** cho lần đầu và **1100 ms**
khi mô hình đã nóng (1417 px, một người). Con số này chưa được chia nhỏ nên không suy ra tỉ lệ
cho từng bước.

Mô hình chiếm phần lớn thời gian ở khung ngắm và **không** thay đổi trong lượt này. Phần tăng
thêm là bước tinh chỉnh mặt nạ, tỉ lệ với số điểm ảnh. Trên Chromium headless, WebGL chạy bằng
phần mềm — máy có GPU thật sẽ nhanh hơn, nhưng đây là số đo duy nhất hiện có.

Bộ lọc dẫn dùng đệm dùng lại (`takeBuffer`/`releaseBuffer`) vì mỗi lượt cần sáu lần làm trơn,
mỗi lần hai mảng cỡ ảnh: ở 1417 px đó là hơn 60 MB cấp phát mới cho một người nếu không tái sử
dụng. Đổi lại, bộ đệm giữ tối đa bốn mảng.

### Chi phí xử lý ảnh (đo trong quá trình phát triển)

- Áp bộ lọc lên ảnh 1200×900: một lần cho mỗi tổ hợp (ảnh × preset), sau đó lấy từ cache.
- Render bố cục 4 khung ở kích thước preview (~600 px rộng): dưới 16 ms trên máy phát triển,
  nên thao tác kéo slider vẫn mượt.
- Xuất 600×1840 JPEG chất lượng 94 %: ~250 kB, dưới 200 ms.
- **Chưa đo riêng** thời gian ghép ảnh nhóm. Bài e2e Together chỉ xác nhận ảnh xuất hiện
  trong ngưỡng chờ 60 s, không đo thời gian ghép — ngưỡng đó quá rộng để coi là số liệu
  hiệu năng.
- Motion giới hạn cứng 4–36 khung, mỗi khung tái dùng `renderToCanvas` rồi giải phóng bằng
  `width = height = 0` sau khi mã hoá. File GIF/video chỉ được tạo khi người dùng bấm nút;
  tab Motion không mount thì không sinh khung nào.
- **Chưa đo** mức tiêu thụ CPU/GPU/pin của Motion và thời gian mã hoá trên thiết bị thật.
  Bài e2e-dev chỉ xác nhận tệp giải mã và phát lại được trên Chromium.

**Chưa đo:** hiệu năng trên điện thoại thật, mức tiêu thụ pin, nhiệt độ thiết bị, và độ trễ
WebRTC trên mạng thật (LAN loopback không đại diện). Các số trên chỉ phản ánh máy phát triển.

---

## 8. Giới hạn kỹ thuật còn tồn tại

Danh sách này là các giới hạn **thật**, không phải TODO. Không có mục nào được giả lập
bằng nút không hoạt động.

### Chưa triển khai

| Tính năng | Lý do |
| --- | --- |
| **Snapora Events / Kiosk Mode** | Phụ thuộc backend và quản lý phiên theo sự kiện. |
| **Chia sẻ bằng QR có thời hạn** | Cần lưu trữ ảnh tạm trên máy chủ. Việc này **phá vỡ** bảo đảm hiện tại "máy chủ không bao giờ thấy nội dung ảnh", nên phải là một quyết định sản phẩm có ý thức, kèm chính sách xoá và mã hoá — chưa làm. |
| **Tự tạo bố cục tuỳ ý** | Template hiện là dữ liệu cố định; người dùng đổi khung chứ không tự dựng lưới. |

### Đã triển khai trong lượt này

| Tính năng | Ghi chú |
| --- | --- |
| **Tách nền trên thiết bị** | MediaPipe `selfie_segmenter`, chạy bằng WebAssembly + GPU tại máy. Không gửi khung hình đi đâu. Xem mục 4.5. |
| **Tinh chỉnh mặt nạ ở độ phân giải ảnh** | Lọc dẫn theo chính ảnh người + khử nhiễm màu biên. Mép dốc hơn 23–39 %, quầng màu nền giảm 81 %, dải biên hẹp 11–30 %. Đo trên ảnh CC0 và khung video người thật. Xem mục 4.7. |
| **Cảnh báo người bị cắt khỏi khung** | `touchesEdge` + dòng cảnh báo có tên trong khung ngắm. Không tự bịa phần cơ thể ngoài khung; hướng dẫn người dùng lùi lại. |
| **Phối sáng giữa các máy** | Đo tông riêng từng người rồi kéo về đích của bối cảnh: phơi sáng, cân bằng trắng, tương phản, gradient sáng trên→dưới, pha màu ánh sáng. Có thanh trượt 0–100 % (0 là tắt), đồng bộ qua máy chủ và đi kèm lệnh chụp. |
| **Studio ảo** | Ghép người đã tách nền vào một bối cảnh chung, có bóng đổ và chuẩn hoá chiều cao. Bốn bối cảnh. |
| **Khung ngắm trước khi chụp** | Dựng trước tấm ảnh cuối theo thời gian thực, cùng phép dựng với ảnh thật. Xem mục 4.6. |
| **Sắp chỗ đứng** | Mỗi người chỉnh vị trí và cỡ của mình; chủ phòng chỉnh được của mọi người. Đi qua máy chủ nên mọi máy thấy cùng bố cục. |
| **Giữ chỗ khi mất kết nối** | Socket đóng không còn xoá người ngay: chỗ được giữ 25 giây và `resume` bằng token mới thật sự hoạt động. Xem mục 4.4. |
| **TURN cấu hình lúc chạy** | `/rtc-config` + biến môi trường, không cần build lại. |
| **Đối chiếu nhiều lớp** | Một gói `verification` gồm hash điểm ảnh + số người + số ô + bố cục + mốc thời gian + số khung thiếu/phục hồi. Đã bỏ bản tin hash-only song song. |
| **Phục hồi khung thiếu** | Lấy khung cùng người ở lần chụp gần nhất; hết khung thì hiện ô có tên. Không bịa khuôn mặt, không đổi chỗ người. Xem mục 4.10. |
| **PWA / offline-first** | Manifest + icon 192/512, service worker cache shell và asset có hash, mở lại khi offline, chụp/chỉnh/xuất ảnh vẫn chạy; Together báo rõ cần mạng. Cập nhật bản mới chỉ khi người dùng bấm nút. Không cache ảnh cá nhân/token/ICE. |
| **Snapora Motion** | GIF, Boomerang, dải ảnh động, video, điện ảnh và dọc mạng xã hội; dùng chung `renderToCanvas`, không thêm dependency. Đã giải mã GIF bằng ImageDecoder và phát video bằng `<video>` trong Chromium. |
| **Đồng ý chia sẻ khung** | Trước khi chụp, mỗi người bật riêng "Share my frame"; trạng thái đi qua máy chủ và được kiểm thử. |

### Giới hạn đã biết trong phần đã triển khai

1. **Chỉ kiểm thử tự động trên Chromium.** Firefox và Safari chưa có trong CI (không có
   runner). Các API dùng đều đã kiểm tra khả dụng bằng feature detection, nhưng hành vi
   thực tế trên Safari iOS chưa được xác nhận.
2. **Hạt phim phụ thuộc độ phân giải.** Preview và export dùng cùng một bitmap nên màu
   giống tuyệt đối; nhưng thumbnail trong thư viện lọc ở độ phân giải thấp hơn, nên hạt
   thô hơn một chút. Đây là đánh đổi có chủ đích để tiết kiệm bộ nhớ.
3. **Ảnh chụp bị giới hạn cạnh dài 1600 px.** Đủ cho in 4×6 ở 300 dpi nhưng không đủ cho
   khổ lớn hơn từ camera 4K.
4. **Chế độ riêng tư / chặn IndexedDB.** Ứng dụng chuyển sang lưu trong bộ nhớ: dùng được
   trong phiên hiện tại nhưng mất dữ liệu khi tải lại. Thanh trạng thái PWA và trang Memories
   **nói rõ** đây là lưu tạm; người dùng có thể xin quyền lưu bền vững ngay trên Memories.
5. **Lịch sử undo không được lưu qua lần tải lại.** Chỉ document và ảnh được lưu.
6. **Text overlay chỉ ngắt dòng khi có ký tự xuống dòng thủ công.** Không tự động wrap theo
   bề rộng, vì chưa có handle kéo rộng hộp chữ.
7. **Khung ảnh trống vẫn được xuất.** Nếu chưa đủ ảnh, tệp xuất sẽ có ô trống màu giấy —
   trung thực nhưng có thể gây nhầm lẫn; UI đã cảnh báo bằng số đếm `n/tổng`.
8. **Không có đồng bộ giữa các thiết bị.** Bản chất local-first. Together là ngoại lệ có
   chủ đích và chỉ đồng bộ trong phiên chụp, không đồng bộ thư viện ảnh.
9. **Chỉ một số khung có kích thước in vật lý.** Template không khai báo `printSize` sẽ
   không hiển thị DPI; điều này là cố ý, tránh con số DPI sai.
10. **Ảnh minh họa trên landing là ảnh sinh tự động.** Chúng dùng cho mục đích trình bày,
    không phải ảnh chụp từ booth thật.
11. **Motion xem trước là khung đầu tĩnh.** Các chế độ GIF/Boomerang/strip xuất ảnh động,
    nhưng ô preview trong studio chỉ vẽ khung 0; người dùng không có nút phát lại trong UI.
    Đây là điểm thiết kế chưa hoàn thiện, không phải lỗi mã hoá — mã hoá và phát lại đã được
    kiểm chứng riêng.
12. **Chất lượng GIF bị giới hạn bởi bảng màu 256 mục.** Bộ lượng tử 6×6×6 + 40 mức xám
    với dithering Bayer nhẹ; ảnh động xem được ở mọi trình duyệt nhưng không trung thực bằng
    JPEG tĩnh của cùng một khung.
13. **Phối sáng bị chặn ở hai đầu, và bị chặn thêm bởi trần điểm sáng.** Hệ số phơi sáng nằm
    trong 0,45–1,7. Ngoài ra, nếu kế hoạch sẽ đẩy điểm sáng nhất của chủ thể vượt 0,96 thì cả
    kế hoạch bị kéo về phía "không làm gì" (mục 4.11.4). Hệ quả cần biết: **tăng mức hiệu chỉnh
    từ 0,5 lên 1,0 gần như không đổi kết quả** trên người mặc đồ tối — vì đã chạm trần bảo vệ
    da. Đây là đánh đổi có chọn: giữ chi tiết da quan trọng hơn khớp đúng tông bối cảnh.
14. **Nguồn quá chặt thì bị chặn, không bị ghép bừa.** Bộ ghép chuẩn hoá theo **chiều cao đầu**
    và lấy khung chặt nhất của cả nhóm (mục 4.11.1). Nguồn chỉ có mặt (phủ < 0,19) bị báo
    `tooTight`, đầu quá nhỏ bị báo `tooFar`, đầu phóng quá 2,5 lần bị báo `lowResolution`, và
    đỉnh đầu chạm mép bị báo `headCut`. Khi có bất kỳ chặn nào, **nút chụp bị vô hiệu** và khung
    ngắm nói rõ từng người cần làm gì. Điều **vẫn chưa** làm được: hướng dẫn người dùng đặt
    camera (góc, khoảng cách) trước khi vào phòng — hiện chỉ phản hồi sau khi đã có hình.

### Giới hạn riêng của Snapora Together

| Giới hạn | Chi tiết |
| --- | --- |
| **Chưa cấu hình TURN trong CI** | Mặc định chỉ có STUN công khai. Hai máy sau NAT đối xứng (4G doanh nghiệp, nhiều mạng công ty) sẽ không nối được. Đã có `/rtc-config` + biến môi trường `TURN_URL`/`TURN_USERNAME`/`TURN_CREDENTIAL` để thêm TURN mà không phải build lại — nhưng **chưa được kiểm thử với một TURN server thật**. |
| **"5 người" mới kiểm bằng 5 context trên một máy** | Xem mục 4.3. Không được đọc thành đã kiểm chứng trên 5 thiết bị thật. |
| **Tách nền đã thử người thật nhưng phạm vi hẹp** | Một ảnh CC0 và một video public domain đã đi qua pipeline thật (mục 4.5). Tóc bay, tay che mặt, nền tối và ánh sáng yếu vẫn chưa có ca thử riêng. |
| **Studio ảo cần tải ~15 MB** | Chỉ ở lần đầu, nhưng trên mạng di động chậm vẫn là một khoản chờ đáng kể. Chưa có phiên bản mô hình nhẹ hơn. |
| **Cần Node server** | Không chạy được trên hosting tĩnh thuần. `/rtc` cần WebSocket upgrade; `/rtc-config` cần route động. |
| **Tối đa 5 người** | Mesh topology: mỗi người giữ 4 kết nối. Vượt quá mức này băng thông tải lên tăng theo cấp số nhân, nên giới hạn là cố ý. |
| **Phục hồi không thay thế được khung thật** | Khung được lấy từ lần chụp khác hoặc ô có tên; ảnh vẫn giữ đúng số người và chỗ đứng, nhưng không còn là khoảnh khắc đúng thời điểm đó. Số khung phục hồi được báo trong giao diện và trong `verification`. |
| **Phòng tự huỷ sau khi hết hạn** | Không có lưu trữ phía máy chủ. Đóng tab là mất phòng. |
| **Chưa có kiểm thử tải** | Chưa đo hành vi với 20 phòng đồng thời. Giới hạn tần suất 80 msg/s mỗi kết nối và 15 lần vào phòng mỗi phút mỗi IP đã có, nhưng chưa kiểm dưới tải thật. |
| **Sắp chỗ đứng mới kiểm với 2 máy** | Phép so sánh điểm ảnh giữa hai máy đã chứng minh điều chỉnh đi tới mọi máy. Với 4–5 người, việc chồng lấn và thứ tự vẽ chưa được kiểm bằng ảnh — chỉ bằng lý thuyết bố cục. |
| **Khung ngắm cập nhật silhouette chậm hơn trước** | Tinh chỉnh mặt nạ tốn thêm ~170 ms mỗi người ở cỡ khung ngắm (đo trong Chromium headless). Với 5 người, silhouette được cắt lại khoảng mỗi 2,5–3 giây thay vì 1,5–2 giây. Bản vẽ vẫn 30 hình/giây; chỉ nhịp cắt lại chậm hơn. |
| **Lọc dẫn chỉ dùng độ sáng** | Tóc cùng độ sáng với nền nhưng khác màu (tóc đỏ trên lá xanh) sẽ không được bám đúng. Chưa có ca thử cho trường hợp này. |
| **Phối sáng không phải relighting** | Là phép nhân/cộng quang trắc trên điểm ảnh, không dựng lại nguồn sáng. Không sửa được người bị chiếu sáng lệch bên mạnh; hướng sáng trong ảnh chỉ là gradient trên→dưới. |
| **Khung ngắm chạy ở 960×600** | Bản xem trước không phải độ phân giải cuối; nó dùng đúng phép dựng nhưng ở kích thước nhỏ hơn. Trên màn hình rất lớn, khung ngắm sẽ hơi mềm so với ảnh tải về. |

### Rủi ro đã xử lý

| Rủi ro | Cách xử lý |
| --- | --- |
| Hai đếm ngược chạy song song | Toàn bộ timer nằm trong `BoothSession`, có `runId` để vô hiệu callback cũ |
| Chụp chồng khi lần trước chưa xong | Cờ `capturing` chặn |
| Camera còn chạy sau khi rời trang | `dispose()` dừng mọi track; có test e2e xác nhận |
| Rò rỉ Object URL | Thu hồi khi xoá ảnh và khi store dispose |
| Rò rỉ canvas | Đặt `width = height = 0` sau khi dùng |
| Ảnh xem trước khác ảnh xuất | Cùng `paintDocument` và cùng bitmap đã lọc |
| Dữ liệu hỏng trong IndexedDB | `normalizeDocument` vá hoặc từ chối |
| Tràn ngang trên di động | Test tự động ở 5 route × 2 khổ màn hình × 2 ngôn ngữ |
| Nút WebP không dùng được | Dò bằng cách mã hóa thử, ẩn/ghi rõ nếu không hỗ trợ |
| Đàm phán lại WebRTC gây nhấp nháy | Mỗi cặp chỉ tạo **một** transceiver `sendrecv`; đổi camera dùng `replaceTrack`, không đàm phán lại |
| Lệch đồng hồ giữa các máy | Đo offset kiểu NTP (`serverTime − (t0 + rtt/2)`), lọc theo RTT nhỏ nhất, gửi `targetAt` theo giờ máy chủ |
| Nghẽn khi truyền khung lớn | Chia gói 12 KB, chờ `bufferedamountlow` trước khi gửi tiếp; trần 3 MB mỗi khung |
| Khung hỏng hoặc cắt cụt vẫn được ghép | CRC32 trên toàn khung; sai CRC thì loại và xin gửi lại thay vì ghép một tấm trắng |
| Một bên mất khung | Bên nhận xin gửi lại đúng khung đó sau nửa thời gian chờ; bên gửi đáp lại cho riêng người hỏi |
| Ảnh nhóm lệch giữa các máy | Thứ tự chỗ ngồi do máy chủ cấp (`seq`), số chỗ cố định theo số người, mốc ngày do chủ phòng chốt, và gói đối chiếu nhiều lớp được công khai — hash chỉ là một trường trong đó |
| Kết nối rơi vào `disconnected` | Bên khởi tạo khởi động lại ICE sau 3,5 giây; bên còn lại chờ offer nên không tranh chấp |
| Mô hình tách nền không chạy | Trạng thái hiện rõ trên giao diện; người không tách được vẫn xuất hiện bằng khung mềm mép |
| Dò mã phòng | 15 lần thử mỗi phút mỗi IP, cộng mã 40 bit |

---

## 9. Những gì chưa được kiểm chứng

Để tránh hiểu nhầm về mức độ hoàn thiện:

- **Chưa thử với camera vật lý.** Toàn bộ kiểm thử camera dùng thiết bị giả lập của Chromium.
  Các trường hợp thật như camera bị ứng dụng khác chiếm, chuyển camera trước/sau trên điện
  thoại, xoay máy giữa chừng — đã có code xử lý nhưng chưa được xác nhận trên thiết bị.
- **Chưa thử Together trên mạng thật.** Cả 5 context chạy trên cùng một máy, kết nối qua
  loopback. Độ trễ, mất gói, NAT đối xứng và hành vi khi một người rớt mạng giữa lúc chụp
  chưa được đo. Không có số liệu nào về chất lượng video ở 4G.
- **Chưa thử tách nền với đủ dạng người thật.** Đã có một ảnh tĩnh và một khung video, cộng
  hai nguồn dùng cho phép đối chứng ở mục 4.7, nhưng **chưa** có ca thử có chủ đích cho tóc
  bay, tay che mặt, quần áo sẫm trên nền tối và ánh sáng yếu. Khăn voan, kính và tóc mảnh
  trước nguồn sáng mạnh chưa được thử lần nào.
- **Chưa đánh giá phối sáng bằng mắt trên ảnh nhóm thật.** Đã đo được trên **hai** người thật ở
  hai nguồn sáng khác nhau (mục 4.8): chênh lệch độ sáng giữa hai người giảm 74 %, nhiệt độ màu
  giảm 35 %, và phép hiệu chỉnh bám theo bối cảnh chứ không phải một bộ lọc cố định. Nhưng
  **chưa** có ảnh ghép **3–5 người thật** ở hai phòng thật, trong một cuộc gọi thật, để so mức
  0 % với 70 % bằng mắt. Hai nguồn hiện có cũng không cùng kiểu khung (một toàn thân 231×280,
  một cận mặt 1080p), nên không dựng được ảnh nhóm trung thực từ chúng.
- **Chưa thử TURN.** Cơ chế cấu hình đã có và trả đúng qua `/rtc-config`, nhưng chưa nối với
  một coturn thật để xác nhận kết nối qua NAT đối xứng.
- **Chưa in thử.** DPI được ghi đúng vào header và tính đúng theo kích thước khai báo, nhưng
  chưa có bản in vật lý để đối chiếu màu.
- **Chưa đo hiệu năng trên di động thật.**
- **Bài a11y của trang chủ từng hỏng một lần trong lượt chạy đủ 49 bài, rồi đạt khi chạy
  riêng và đạt lại ở lượt đầy đủ kế tiếp.** Nguyên nhân khả dĩ là axe quét đúng lúc hiệu ứng
  hiện dần của trang chủ đang chạy (độ mờ trung gian làm tương phản tụt). Chưa sửa vì chưa
  tái hiện được; đây là **flakiness đã biết**, không phải lỗi mới.
- **Chưa có visual regression test.** Ảnh chụp màn hình được dùng để đánh giá thủ công trong
  quá trình phát triển, không được lưu làm baseline tự động (dễ lệch giữa các máy do khác
  biệt font rendering).
- **Chưa kiểm thử với trình đọc màn hình thật** (NVDA, VoiceOver). Đã kiểm bằng axe và các
  test bàn phím, nhưng trải nghiệm đọc thực tế chưa được đánh giá.
- **Chưa kiểm thử bản dịch bằng người bản ngữ.** Từ điển tiếng Việt do người viết code soạn;
  thuật ngữ đã thống nhất nhưng chưa qua hiệu đính chuyên nghiệp.
- **Chưa kiểm trên Firefox và WebKit.** CI chỉ có Chromium; WebAssembly + WebGL2 + WebRTC +
  `MediaRecorder` đều đã feature-detect nhưng chưa chạy thật trên hai engine kia. Riêng
  Firefox/WebKit có thể không hỗ trợ cùng một codec MP4/WebM như Chromium; UI sẽ báo
  "trình duyệt không mã hoá được video" thay vì tuyên bố xuất được.
- **Chưa đo Motion trên thiết bị yếu.** Số khung bị giới hạn và canvas được giải phóng, nhưng
  chưa có số liệu RAM/CPU/pin thực tế.

---

## 10. Kết luận

Snapora chạy được end-to-end: mở camera, chụp, chỉnh sửa không phá hủy, lưu cục bộ, xuất
ảnh in được với DPI đúng, cài như PWA và tiếp tục chụp/xuất khi offline. Snapora Together
cho phép tối đa 5 người chụp một tấm ảnh nhóm thật, với **đối chiếu nhiều lớp** — nội dung,
số người, số ô, bố cục và độ đầy đủ của khung — chứ không chỉ kích thước hay hash. Chế độ
studio ảo đã tách nền thành công trên ảnh và video có người thật, chạy hoàn toàn trên thiết
bị. Snapora Motion tạo GIF và video từ chính engine render đã có; định dạng chỉ được công bố
sau khi giải mã và phát lại thật trong Chromium. Giao diện chạy được ở tiếng Việt và tiếng
Anh mà không mất trạng thái phiên. Không có nút giả, không có kết quả kiểm thử giả.

Lượt ảnh nhóm bổ sung tầng **hình học** — tầng quyết định ảnh nhóm đúng hay sai. Bộ ghép cũ
chuẩn hoá theo chiều cao silhouette nhìn thấy, nên người ngồi sát webcam bị phóng tới **4,00×**
so với người đứng xa. Nay mọi người được chuẩn hoá theo **chiều cao đầu**, cả nhóm lấy khung
**chặt nhất** trong các thành viên, và khi dữ liệu nguồn không đủ thì **nút chụp bị vô hiệu**
kèm lời giải thích thay vì ghép bừa. Đo trên ba nguồn thật ở ba khung hình khác nhau
(0,723 · 0,580 · 0,229): cả ba đầu vẽ ra **492,9 px**, không ai bị chặn, không ai bị cắt mép.
Khung vẽ được cắt theo nội dung (2400×1500 → 2400×979) nên nhóm không còn lơ lửng dưới một
khoảng trời trống. Đồng thời sửa được lỗi phối sáng làm cháy mặt: **+34 % và chạm 255** xuống
**+10,5 % và 239**.

Điều **chưa** đạt: chưa có alpha matting đầy đủ cho vùng thật sự bán trong suốt, chưa có
relighting, chưa có ảnh nhóm 3–5 người thật từ **nhiều phòng thật**, và cỡ mặt giữa người đội
mũ rộng / tóc phủ vai với người tóc ngắn vẫn lệch vì phép đo đầu tính cả tóc (sai số đo được
+22 % và +58 % — mục 4.11.6). Khung ngắm cũng chậm lại khoảng 40 % nhịp cắt lại. Những điểm
này nằm ở mục 8, 9 và 11 thay vì được viết thành "đã hoàn thiện".

Năm kết luận của bản báo cáo trước đã được sửa vì thiếu căn cứ: "cùng kích thước nghĩa là
cùng ảnh" (sai), "hash trùng là đủ" (sai — đã thay bằng đối chiếu nhiều lớp), "hỗ trợ 5
người" (nay kiểm 5 context nhưng vẫn một máy), "tách nền chưa thử người thật" (nay có ảnh và
video thật), và "chưa có PWA/Motion" (nay đã triển khai và kiểm chứng codec).

Các khoảng trống còn lại — thiết bị vật lý, mạng thật/TURN thật, Firefox/WebKit, tóc/tay
trong điều kiện khó, hiệu năng Motion trên máy yếu — được liệt kê rõ ở mục 8 và 9 thay vì
che đi bằng số lượt test.

---

## 11. Kết luận GO / NO-GO

Câu hỏi duy nhất của lượt này: **có dựng được ảnh nhóm 2–5 người ở nhiều máy trông như đứng
cạnh nhau thật hay không?**

### Kết luận: **CONDITIONAL GO**

Điều đã chứng minh được, có ảnh và số đo:

- Cơ chế hình học đã đúng. Ba người ở ba khung hình khác nhau (bán thân 0,72 · bán thân 0,58
  · cận 0,23) dựng ra **cùng một cỡ đầu 492,9 px**, vai thẳng hàng, không ai bị cắt bởi mép.
  Lỗi cũ — phóng người cận mặt lên **4,00×** — nay là bài kiểm chặn regression.
- Sản phẩm **từ chối** dựng ảnh khi dữ liệu không đủ, thay vì dựng bừa rồi cảnh báo suông:
  nút chụp bị vô hiệu, khung ngắm nêu tên người và việc cần làm.
- Phối sáng không còn làm cháy mặt: +34 % và chạm 255 → **+10,5 % và 239**.

Điều **chưa** chứng minh được, và vì sao chưa thể gọi là GO:

| Vấn đề | Trạng thái | Có giải được bằng kỹ thuật hiện có? |
| --- | --- | --- |
| Cỡ mặt không đều giữa người đội mũ / tóc phủ vai và người tóc ngắn | Sai số đo được +22 % và +58 % (mục 4.11.6) | **Có**, nhưng phải bằng mốc từ mô hình mặt. Mô hình hiện có bỏ sót 1/4 ảnh mẫu và báo nhầm, nên chưa dùng làm mốc chung được. Cần một mô hình landmark mặt (không phải hộp) ổn định hơn |
| Nhóm 3–5 người khung đầu–ngực không lấp đầy khung 3:2 | Đã xử lý bằng cách **cắt khung theo nội dung** (2400×979), nhưng 5 người sẽ cho ra dải rất ngang | **Một phần.** Cách đúng cho 5 người là **xếp hai hàng**, việc chưa làm |
| Ảnh nhóm 3–5 người thật từ **nhiều phòng thật** | **Chưa có.** Mọi ảnh nhóm trong báo cáo được dựng từ ảnh tĩnh qua chính pipeline sản phẩm, không qua một cuộc gọi thật | **Có** — cần thiết bị và mạng thật, không phải nghiên cứu thêm |
| Alpha matting đầy đủ cho vùng bán trong suốt (khăn voan, tóc mảnh trước sáng mạnh) | **Chưa có.** Hiện là lọc dẫn + khử nhiễm màu biên | **Có** — có mô hình matting chuyên dụng, chưa tích hợp |
| Relighting thật (không chỉ gradient trên→dưới) | **Chưa có** | **Có** nhưng nặng; và có rủi ro đổi identity nếu dùng mô hình sinh |
| Kiểm chứng trên thiết bị vật lý, TURN thật, Firefox/WebKit | **Chưa có** | **Có** — thuần hạ tầng, không phải rủi ro kỹ thuật |

Vì sao vẫn là GO có điều kiện chứ không phải NO-GO: lỗi **hình học** — thứ từng làm ảnh nhóm
sai về bản chất — đã được sửa ở gốc và có bài kiểm chặn. Những gì còn lại là (a) một phép đo
cần mô hình tốt hơn, (b) một tính năng bố cục chưa làm (hai hàng), và (c) kiểm chứng hạ tầng.
Không có mục nào là "không có cách giải".

Điều kiện để chuyển sang GO:

1. Thay mốc chiều cao đầu bằng landmark mặt ổn định (mắt–cằm), và **đo lại** tỉ lệ cỡ mặt
   giữa các thành viên trên cùng ba nguồn ở mục 4.11.2.
2. Xếp hai hàng cho nhóm 4–5 người, để khung 3:2 vẫn dùng được mà không thành dải ngang.
3. Một cuộc chụp thật 3 người trên 3 thiết bị thật, mạng thật, có TURN — và **lưu ảnh**.
4. Đánh giá bằng mắt độc lập trên ≥ 10 ảnh nhóm, có ghi cả ca hỏng.

Nếu mục 1 và 3 không làm được thì kết luận phải hạ xuống **NO-GO cho 3–5 người**, và sản phẩm
chỉ nên công bố ảnh nhóm **2 người** — trường hợp đã dựng được đúng và không phụ thuộc vào
phép đo đầu bị tóc che.
