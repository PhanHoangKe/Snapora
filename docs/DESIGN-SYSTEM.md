# Design System — Snapora

Tài liệu này mô tả đúng những gì đang chạy trong sản phẩm. Mọi màu, font, bo góc và
shadow dưới đây là token thật trong `src/styles/theme.css`; component không được tự
viết mã màu. Ngoại lệ duy nhất là **màu nội dung ảnh** — màu chữ, sticker và glow do
người dùng chọn trong `LayersPanel`/`layout.ts`, vốn là dữ liệu chứ không phải giao diện.

---

## 1. Định hướng

Snapora là **một buồng chụp ảnh nhỏ, ấm, in trên giấy kem** — không phải một web app
thuần kỹ thuật số.

Hai thế giới màu, một ngôn ngữ:

| Thế giới | Cảm giác | Dùng cho |
| --- | --- | --- |
| **Giấy** (`paper`) | Kem ấm như giấy ảnh, mực nâu, phấn pastel | Trang chủ, thư viện khung, kỷ niệm, sảnh Together, 404 |
| **Ca cao** (`night`) | Nâu ca cao ấm như buồng tối rọi đèn an toàn | Khung ngắm, sân khấu studio, phòng Together, footer |

Nguyên tắc: **bức ảnh là yếu tố sáng nhất trên màn hình**. Nền tối không phải để
"ngầu" — nó để mắt không phải điều tiết khi nhìn vào khung ngắm, và để ảnh nổi lên
như một bản in thật.

Khu vực khám phá cần sáng và thoáng để đọc; khu vực chụp cần tối để tập trung. Hai
thế giới gặp nhau bằng **đường cắt có chủ ý**, không bằng gradient:

- Studio: vỏ kem, header kem, sidebar kem; chỉ **tấm sân khấu** là ca cao.
- Landing → footer: dải màu in thử dày 6 px đánh dấu chỗ đổi thế giới.
- Phòng Together: sảnh giấy → phòng ca cao sau khi vào phòng.
- Trong phòng tối, `--safelight` là một quầng hồng rất nhẹ, không phải gradient trang trí.

---

## 2. Nhận diện

**Wordmark.** `snapora.` — Fraunces, chữ thường, tracking `-0.02em`, dấu chấm cuối màu
nhấn. Trên nền tối dấu chấm tự đổi sang `accent-lift`. Đây là chi tiết nhận diện duy
nhất; không có biểu tượng riêng.

**Favicon / app mark.** Khung dọc ba ô trên nền `night` (`#2A2320`), giấy `night-ink`,
ba ô mực `ink`, chấm `accent-lift` ở đáy. Nguồn duy nhất là `public/favicon.svg`; icon
PWA sinh lại bằng `node scripts/build-icons.mjs`, không xuất tay.

**Quy tắc:** không bóp méo, không đổi màu dấu chấm, không đặt wordmark trên nền ảnh
phức tạp mà không có lớp phủ.

Trong studio trên di động, wordmark được thay bằng **nút quay lại buồng chụp**: người
dùng đang ở trình chỉnh sửa toàn màn hình và cần đường về để chụp thêm, quan trọng hơn
một logo lặp lại. Từ `sm` trở lên, wordmark và link "Buồng chụp" cùng xuất hiện.

---

## 3. Bảng màu

### Thế giới giấy

| Token | Mã | Dùng cho |
| --- | --- | --- |
| `paper` | `#FBF6EE` | Nền trang |
| `card` | `#FFFCF7` | Bề mặt nổi: thẻ, ô nhập, hộp thoại |
| `sand` | `#F3E9DC` | Dải nền phụ, rãnh control, kệ khung |
| `sand-deep` | `#EADCCC` | Hover trên bề mặt phụ |
| `ink` | `#342C28` | Chữ chính, nút đậm |
| `ink-2` | `#5C4B42` | Chữ phụ, mô tả |
| `ink-3` | `#715D52` | Nhãn nhỏ, metadata |

### Thế giới ca cao

| Token | Mã | Dùng cho |
| --- | --- | --- |
| `night` | `#2A2320` | Nền không gian làm việc |
| `night-deep` | `#1F1A18` | Nền khung ngắm — tối hơn vỏ UI để ảnh nổi |
| `night-2` | `#352C28` | Bề mặt nổi trên nền tối |
| `night-3` | `#433833` | Bề mặt phụ, tab đang chọn |
| `night-ink` | `#FBF3E9` | Chữ chính trên nền tối |
| `night-ink-2` | `#D8C8BA` | Chữ phụ |
| `night-ink-3` | `#B8A596` | Nhãn nhỏ |

### Nhấn

| Token | Mã | Dùng cho |
| --- | --- | --- |
| `accent` | `#A85255` | Hành động chính trên nền sáng |
| `accent-hover` | `#8E4245` | Hover/active của `accent`; chữ nhấn trên nền `accent-soft` |
| `accent-lift` | `#F2A9A4` | Nhấn trên nền tối |
| `accent-ink` | `#FFF8F4` | Chữ trên nền `accent` |
| `accent-soft` | `#F6DEDA` | Nền cảnh báo nhẹ, chip đang chọn |

### Giấy màu phụ

Dùng như **giấy màu cắt dán**, không dùng làm gradient.

| Token | Mã | Dùng cho |
| --- | --- | --- |
| `rose` | `#F2D3D6` | Dải marquee, thẻ quy trình, mảnh collage |
| `lilac` | `#E8E0F2` | Khối phim, nền sau bản in hero |
| `peach` | `#F8DDCE` | Khối kết, quầng hero |
| `butter` | `#F6E8C8` | Washi tape, ghi chú, nhãn dán |
| `sage` | `#4E6047` | Trạng thái đồng thuận, "đã xong" |
| `sage-soft` | `#DFE9D7` | Nền trạng thái đồng thuận |

### Đường kẻ

| Token | Giá trị |
| --- | --- |
| `line` | `color-mix(in srgb, #342C28 13%, transparent)` |
| `line-strong` | `color-mix(in srgb, #342C28 26%, transparent)` |
| `line-night` | `color-mix(in srgb, #FBF3E9 14%, transparent)` |
| `line-night-strong` | `color-mix(in srgb, #FBF3E9 28%, transparent)` |

### Tỷ lệ tương phản đã đo

Đo bằng `node scripts/palette-check.mjs` — script thoát với mã lỗi nếu bất kỳ cặp nào
dưới ngưỡng, nên bảng này không thể lệch khỏi mã nguồn.

| Cặp | Tỷ lệ | Chuẩn |
| --- | --- | --- |
| `ink` trên `paper` | 12,70 : 1 | AAA |
| `ink-2` trên `paper` | 7,68 : 1 | AAA |
| `ink-3` trên `paper` | 5,76 : 1 | AA |
| `ink-3` trên `sand-deep` | 4,60 : 1 | AA (mức thấp nhất) |
| `accent` trên `paper` | 4,88 : 1 | AA |
| `accent-ink` trên `accent` | 4,99 : 1 | AA |
| `accent-hover` trên `accent-soft` | 5,43 : 1 | AA |
| `night-ink` trên `night` | 14,05 : 1 | AAA |
| `night-ink-2` trên `night` | 9,48 : 1 | AAA |
| `night-ink-3` trên `night` | 6,52 : 1 | AA |
| `accent-lift` trên `night` | 8,08 : 1 | AA |
| `sage` trên `paper` | 6,32 : 1 | AA |

### Quy tắc dùng màu

- Màu nhấn chỉ dành cho **một** việc mỗi màn hình: hành động chính hoặc trạng thái đang
  chọn. Nếu hai thứ cùng màu nhấn, một trong hai sai.
- Trên nền tối **luôn** dùng `accent-lift`, không dùng `accent`: bản đậm không đủ tương
  phản trên ca cao.
- Chữ trên nền `accent` luôn là `accent-ink`. Chữ nhỏ trên nền `accent-soft` dùng
  `accent-hover`; không đặt `accent` lên `accent-soft` (4,09 : 1 — trượt AA).
- `accent` không dùng làm chữ nhỏ trên `rose`, `peach`, `butter`; các nền đó chỉ dùng
  với `ink`/`ink-2` hoặc cho icon, viền, dấu chấm.
- Không dùng gradient trang trí. Chỉ có ba lớp phủ có chủ đích: `--safelight` trong
  phòng tối, scrim chân ảnh trong `PeerTile` để chữ đọc được trên video, và grain SVG.
- Không dùng bóng mờ làm nền. Độ sâu đến từ tương phản, đường kẻ và khoảng trắng.

---

## 4. Typography

| Vai trò | Font | Token | Dùng cho |
| --- | --- | --- | --- |
| Display | **Fraunces Variable** | `--font-display` | Tiêu đề, số đếm ngược, chữ trên ảnh |
| Body | **Inter Variable** | `--font-sans` | Đoạn văn, nhãn, nút, nội dung panel |
| Technical | **Roboto Mono** | `--font-mono` | Số khung, DPI, mã phòng, ngày tháng, metadata |

Cả ba self-host qua `@fontsource` (SIL OFL) — không gọi Google Fonts, không phụ thuộc
mạng ngoài. Đã kiểm tra glyph tiếng Việt (`ữ ộ ạ Đ ă ố ệ Ư`) bằng
`node scripts/font-probe.mjs`.

### Vì sao đổi font

Bộ font cũ (Instrument Serif + IBM Plex Mono) **không có glyph tiếng Việt**. Trình duyệt
lặng lẽ thay bằng font dự phòng, nên tiêu đề và nhãn tiếng Việt bị trộn hai bộ chữ trên
cùng một dòng. Fraunces còn mang lại đúng cảm giác cần có: serif ấm, đầu nét hơi mềm
(`SOFT 48`), giống chữ in trên bao bì phim hơn là chữ trên tạp chí thời trang.

### Nhãn

Đây là thay đổi quan trọng so với bản cũ:

- `.label` — **Inter** 11 px, semibold, in hoa, tracking `0.12em`.
- `.label-sm` — **Inter** 9 px, semibold, in hoa, tracking `0.1em`.
- `.label-mono` — **Roboto Mono** 11 px, in hoa, chỉ dùng cho metadata kỹ thuật.

Nhãn giao diện dùng sans để đọc như nhãn giấy, không như log phần mềm. Mono chỉ xuất
hiện khi con số cần thẳng cột hoặc khi đó là dữ liệu kỹ thuật thật.

### Thang chữ

| Lớp | Token | Kích thước | Ghi chú |
| --- | --- | --- | --- |
| Micro | `text-micro` | 9 px | Ghi chú mép phim, số khung |
| Label | `text-label` | 11 px | Nhãn in hoa |
| Caption | `text-caption` | 12 px | Metadata, ghi chú dưới ảnh |
| Small | `text-sm` | 13 px | Nội dung phụ trong panel |
| Body | `text-base` | 15 px | Đoạn văn chính, line-height `1.65` |
| Lead | `text-lead` | 17 px | Đoạn mở đầu |
| Hero | `clamp(2.4rem, 5vw, 4.5rem)` | | line-height `0.98` |
| Section | `clamp(1.8rem, 3.2vw, 2.7rem)` | | line-height `1.05` |

**Quy tắc:** tiêu đề dùng serif và thường có một dòng in nghiêng. Nhãn giao diện dùng
sans in hoa. Không dùng serif cho nội dung dài, không dùng mono cho đoạn văn.

---

## 5. Khoảng cách, bố cục, hình khối

- Đơn vị cơ sở 4 px; nhịp dọc chủ yếu 8 / 12 / 16 / 24 / 40 / 64 / 96.
- Container tối đa `1560px` cho landing và kỷ niệm, `1600px` cho booth, `1700px` cho
  studio, `1500px` cho phòng Together.
- Lề ngang: `20px` di động, `40px` từ `md`.
- Landing dùng lưới 12 cột; nội dung chính 6–7 cột, phần hình ảnh 5–6 cột.
- Đường kẻ `1px` tạo nhịp; không dùng khung bao quanh mọi thứ.

### Bo góc

| Token | Giá trị | Dùng cho |
| --- | --- | --- |
| `radius-xs` | 5 px | Nút nhỏ dạng chip, ô chọn, nhãn dán |
| `radius-sm` | 9 px | Control, ô nhập, bề mặt nhỏ |
| `radius-md` | 14 px | Thẻ điều khiển trong phòng Together |
| `radius-lg` | 20 px | Thẻ lớn, khung ảnh, hộp thoại, sân khấu |
| `radius-xl` | 28 px | Khối editorial lớn, dải phim |
| `full` | 999 px | **Chỉ** nút, segmented control, pill trạng thái, chấm |

Ảnh và bản in giữ cạnh gần thẳng (3–6 px) — đó là hình dạng của giấy ảnh. Không bo tròn
mọi thứ thành "card". Nút dùng pill, nhưng bề mặt không đi theo pill trừ khi đó là
control.

### Đổ bóng

| Token | Dùng cho |
| --- | --- |
| `shadow-hairline` | Nút sáng, chip, control nhỏ |
| `shadow-pill` | Tab đang chọn |
| `shadow-header` | Header dính khi cuộn |
| `shadow-control-dark` | Control đang chọn trên nền tối |
| `shadow-print` | Bản in nằm trên bàn |
| `shadow-lift` | Ảnh lớn, hộp thoại, sân khấu |
| `shadow-night` | Vật thể nổi trên nền tối |

Mọi shadow đều nhuốm nâu ấm, không dùng đen xám — bóng xám trên nền kem trông như lỗi
hiển thị.

### Chuyển giữa hai thế giới

Không có dải gradient lớn. Chuyển thế giới diễn ra theo ba cách:

| Cách | Đặt ở | Vì sao |
| --- | --- | --- |
| Đường cắt + dải màu in thử | Landing → footer | Dải màu 6 px là dấu hiệu của phòng in, không phải hiệu ứng |
| Sân khấu tối trong vỏ kem | Studio, booth | Ảnh là trung tâm; phần còn lại vẫn là giấy |
| Đổi route | Sảnh Together → phòng | Người dùng biết mình đã "vào phòng" |

`--safelight` chỉ là quầng sáng radial rất nhẹ trong phòng tối; nó không thay đổi màu
nền và không dùng ở landing.

---

## 6. Chuyển động

| Tình huống | Thời gian | Easing |
| --- | --- | --- |
| Hover màu nền/viền | 200 ms | linear |
| Hiện dần khi cuộn | 900 ms | `cubic-bezier(0.22, 1, 0.36, 1)` |
| Vào trang (hero) | 850 ms, lệch 40–300 ms | cùng easing |
| Hộp thoại | 320 ms | cùng easing |
| Đếm ngược | 320 ms mỗi số | cùng easing |
| Màn trập | 420 ms | ease-out |
| Marquee | 52 s / vòng | linear |

`Reveal` có fallback 1.600 ms để nội dung không bao giờ bị kẹt ở trạng thái ẩn nếu
IntersectionObserver không chạy. `prefers-reduced-motion: reduce` tắt toàn bộ animation
và transition, đồng thời đặt `opacity: 1` / `transform: none` cho mọi phần tử reveal.

Không dùng parallax, không animation lặp vô hạn ngoài marquee (marquee cũng dừng khi
giảm chuyển động).

---

## 7. Thành phần

| Thành phần | File | Ghi chú |
| --- | --- | --- |
| `Button` | `ui/Button.tsx` | 6 biến thể, 3 kích thước; **pill**, Inter medium; nhấn xuống 1 px |
| `Wordmark` / `Eyebrow` | `ui/Wordmark.tsx` | Nhận diện và nhãn mục |
| `Slider` | `ui/controls.tsx` | Track 4 px, thumb 16 px màu nhấn (tự đổi bản sáng trên nền tối) |
| `Segmented` | `ui/controls.tsx` | Pill, có `tone` sáng/tối, `aria-pressed`; rãnh `sand` / `night-ink/10` |
| `Toggle` | `ui/controls.tsx` | `role="switch"` |
| `Dialog` | `ui/Dialog.tsx` | Portal, bẫy focus, Escape, bottom-sheet trên mobile; `rounded-lg` |
| `Toast` | `ui/Toast.tsx` | `aria-live="polite"`, tự tắt sau 4,2 s |
| `CanvasStage` | `ui/CanvasStage.tsx` | Render document, tự co giãn |
| `FitStage` | `ui/FitStage.tsx` | Đặt nội dung theo chiều cao khả dụng |
| `FilterPreview` | `ui/FilterPreview.tsx` | Ảnh mẫu qua đúng pipeline màu |
| `Icon` | `ui/icons.tsx` | 28 icon SVG 24×24, nét 1,4 px |
| `LanguageToggle` | `ui/LanguageToggle.tsx` | Hai nút `VI` / `EN` dạng pill, `aria-pressed` |
| `SiteHeader` / `SiteFooter` | `ui/` | Header đổi nền khi cuộn; menu di động toàn màn hình; footer mở bằng dải màu in thử |
| `PwaStatus` | `ui/PwaStatus.tsx` | Trạng thái ngoại tuyến, lưu trữ tạm, bản cập nhật |
| `TogetherEntry` | `pages/together/TogetherEntry.tsx` | Sảnh nhóm — **nền giấy** |
| `RoomView` | `pages/together/RoomView.tsx` | Phòng chờ — nền ca cao |
| `PeerTile` | `pages/together/PeerTile.tsx` | Ô 3:4 của một người, tự soi gương, nhãn chủ phòng |
| `ResultPanel` | `pages/together/ResultPanel.tsx` | Ảnh nhóm, kích thước, tải/chia sẻ/lưu/chụp lại |

### Biến thể nút

| Biến thể | Nền sáng | Nền tối | Dùng cho |
| --- | --- | --- | --- |
| `primary` | mực đậm, chữ giấy | — | Hành động chính, điềm tĩnh |
| `accent` | hồng phấn khô, chữ `accent-ink` | — | Hành động duy nhất được phép "to" trên trang |
| `light` | — | giấy sáng, chữ mực | Hành động chính trên nền tối |
| `ghost` | viền mảnh | — | Hành động phụ |
| `ghost-dark` | — | viền mảnh | Hành động phụ trên nền tối |
| `quiet` | không viền | không viền | Hành động phá huỷ nhẹ, đứng cuối |

Nút không dùng chữ mono in hoa — đó là giọng của phần mềm, không phải của một buồng
chụp ảnh.

### Trạng thái bắt buộc

Mỗi control tương tác phải có: `hover`, `focus-visible`, `active`, `disabled`, và
`aria-pressed` hoặc `aria-checked` khi là control bật/tắt. Trạng thái `disabled` phải
**vẫn đọc được** — dùng `disabled:opacity-40` trên nền tương phản cao, hoặc đổi hẳn sang
dạng viền mờ (nút "Chụp nhóm" trong phòng chờ làm cách thứ hai vì nền tối làm mờ cả khối
sẽ thành một ô xám chết).

`select` gốc của trình duyệt luôn vẽ nền sáng. Trong `.on-dark`, `theme.css` ghi đè cả
nền, viền và màu chữ cho `select` và `option`; nếu không, bộ chọn phim trong phòng nhóm
sẽ là một ô trắng chói giữa phòng tối.

### Ngôn ngữ trong giao diện

Chuyển ngôn ngữ là thao tác **cục bộ trên cùng một bố cục**, không phải hai giao diện song song.
Vì vậy mọi nhãn phải chịu được chênh lệch độ dài giữa tiếng Việt và tiếng Anh:

- Không đặt nhãn trong khung có chiều rộng cố định; dùng `min-width` hoặc để nội dung tự co.
- Nút trong thanh công cụ dùng `whitespace-nowrap` và cho phép xuống hàng ở `flex-wrap`.
- Số đếm và ngày tháng luôn đi qua `Intl.*`, không ghép chuỗi thủ công.
- Chữ trang trí (mã phòng, số khung) dùng mono + `tabular-nums` để không nhảy bề rộng.
- Nhãn truy cập phải bắt đầu bằng chính chữ đang hiển thị (WCAG 2.5.3) — đây là lý do
  `LanguageToggle` có nhãn dạng `"EN — Chuyển sang tiếng Anh"`.
- Mọi khoá từ điển phải được dùng ở đâu đó; test `i18n.test.ts` chặn khoá chết.

---

## 8. Tiếp cận

Mục tiêu: **WCAG 2.2 AA**.

1. **Tương phản** — chữ nhỏ đạt tối thiểu 4,5 : 1; chữ lớn 3 : 1. Mọi cặp màu dùng trong
   sản phẩm đã được đo tự động (bảng ở mục 3).
2. **Tên truy cập** — nếu phần tử có `aria-label`, chuỗi đó phải chứa cả phần chữ đang hiển thị.
   Cách an toàn nhất: để nội dung tự đặt tên, chỉ dùng `aria-label` cho control chỉ có icon.
3. **Bàn phím** — mọi chức năng dùng được không cần chuột. Space/Enter chụp ảnh, Ctrl/Cmd+Z
   hoàn tác, Escape bỏ chọn hoặc đóng hộp thoại. Có link "Skip to content".
4. **Focus** — viền `2px` màu nhấn, offset `3px`; trên nền tối viền dùng `accent-lift`.
5. **Chuyển động** — tôn trọng `prefers-reduced-motion`.
6. **Canvas** — mỗi canvas có `role="img"` và `aria-label` mô tả; nội dung quan trọng
   không chỉ tồn tại trong canvas mà còn có bản dạng chữ trong panel.
7. **Thông báo** — toast nằm trong vùng `aria-live="polite"`.
8. **Ngôn ngữ** — tiếng Việt mặc định, tiếng Anh tuỳ chọn. `<html lang>` cập nhật theo lựa chọn.
9. **`color-scheme`** — `light` cho toàn trang, `dark` cho `.on-dark`, để thanh cuộn và
   control gốc của trình duyệt không lệch tông.
10. **Vùng chạm** — nút chính cao 44–52 px; nút icon trong header studio 36 px nhưng có
    khoảng đệm xung quanh; trên mobile, nút xoá phiên trong Kỷ niệm luôn hiện thay vì
    chỉ hiện khi hover.

---

## 9. Các màn hình

| Màn hình | Nền | Điểm nhấn thị giác |
| --- | --- | --- |
| Landing | `paper`, các khối pastel | Bản in thật trên bàn giấy; marquee hồng; kệ khung trên `sand` |
| Booth | `paper` + khung ngắm ca cao | Khung ngắm là vật tối duy nhất; ảnh chụp nổi lên trong đó |
| Studio | Vỏ kem + sân khấu ca cao | Tác phẩm là vùng tối, công cụ là bề mặt giấy |
| Memories | `paper` | Bức tường ảnh in: bản in nghiêng nhẹ, washi tape, đế ca cao |
| Together entry | `paper` | Thẻ giấy mời, hàng đợi thông tin |
| Together room | `night` | Các ô chân dung 3:4 và sân khấu nhóm |
| 404 | `paper` + mảng pastel | Ba bản in giấy dán lệch, không dùng hình minh hoạ AI |

### Landing

- **Hero** — nền giấy với ba mảng giấy màu (`peach`, `sage-soft`, `butter`) đặt lệch như
  collage. Bên phải là "bàn in": dải 4 khung trên nền `lilac` và một polaroid chồng lên,
  có washi tape. Ảnh do engine render, không phải ảnh chụp màn hình.
- **Marquee** — dải `rose` chạy chữ, dừng khi giảm chuyển động.
- **Process** — bốn thẻ `rose` / `lilac` / `sage-soft` / `butter`, viền mảnh.
- **Frames** — cả khu vực trên nền `sand`; mọi bản in đứng trên một đường chân chung.
- **Film** — khối `lilac` lớn với hai quầng giấy `rose`/`butter`; ảnh mẫu nằm trong khung
  `card`, chọn preset bằng danh sách chip.
- **Privacy** — nền giấy, ba thẻ pastel; icon trong đĩa `card/80`.
- **Closing** — khối `peach` với quầng `butter`/`rose`; CTA nằm trên thẻ giấy dán tape.
- **Footer** — ca cao, mở đầu bằng dải 5 màu in thử; grain rất nhẹ.

### Booth

- Header giấy: wordmark, nhãn "Buồng chụp", tên khung, language toggle, link studio.
  Trên mobile, link studio thu thành nút icon tròn có `aria-label`.
- Khung ngắm là thẻ ca cao lớn, viền `night`, bo `radius-lg`. Trạng thái camera tắt dùng
  chữ serif, mô tả ngắn và hai nút: `accent-lift` "Bật camera", `ghost-dark` "Tải ảnh lên".
- Dưới khung ngắm: nút tải ảnh, toàn màn hình, màn trập tròn `accent` lớn, đếm số khung.
- Cột phải: dải ảnh đã chụp, lưới khung, bảng cài đặt dạng hàng có đường kẻ, nút mở studio.
- Trên mobile, cột phải xuống dưới; lưới khung 2 cột; màn trập vẫn là tâm điểm.

### Studio

- Vỏ `paper`; header giấy có wordmark (desktop), link quay lại (mobile), undo/redo,
  language toggle, nút "Xuất ảnh" `accent`.
- Sân khấu là thẻ `night-deep` lớn, có `safelight`, header mảnh ghi tên khung và số khung
  đã điền. Bản in nằm giữa, không có viền trang trí quanh canvas.
- Sidebar `card`: thanh tab dạng pill (5 tab), tab đang chọn là pill mực đậm; panel bên
  dưới dùng token sáng. Các lựa chọn đang chọn dùng viền `accent` + nền `accent-soft`.
- Trạng thái rỗng là một thẻ tối nổi trên sân khấu, có CTA `accent` quay lại booth — không
  dùng minh hoạ giả.
- Mobile: sân khấu cao `54dvh`, thanh tab nằm ngay dưới, panel cuộn tiếp. Nút quay lại
  thay wordmark để luôn có đường về booth.

### Memories

- Nền giấy, tiêu đề serif có dòng in nghiêng; hàng thống kê dùng số mono.
- Bản in trong thư viện là **vật thể**: thẻ `card`, đệm ảnh `sand/60`, washi tape ở mép
  trên, xoay ±0,6° luân phiên, hover thẳng lại và nâng bóng.
- Footer của mỗi bản in: tên khung (serif), metadata (sans in hoa), ngày (mono).
- Nút xoá nằm trong đĩa `card/90` ở góc, luôn hiện trên mobile.
- Trạng thái rỗng: ba bản in giấy xếp lệch + tape, lời mời quay lại booth.

### 404

Nền giấy, wordmark lớn, tiêu đề serif, mảng `rose`/`lilac` và một bản in dán tape. Không
dùng hình minh hoạ hay emoji.

---

## 10. Không gian Snapora Together

Together là phòng chờ nhiều người, nhưng **không** được trông như một cuộc gọi video.

### Sảnh nhóm — nền giấy

Người dùng đang mời nhau, chưa nhìn vào ống kính: sảnh nằm trong thế giới giấy, ấm và mời gọi.
Khi vào phòng, giao diện mới chuyển sang ca cao. Đây là chỗ duy nhất trong sản phẩm mà một
luồng đi từ sáng sang tối ngay trong cùng một tính năng.

- Form trong thẻ `card` viền `line`, ô nhập nền `paper`, viền `line-strong`, focus viền `ink`.
- Nút "Tạo phòng" là `primary` (mực đậm); "Vào phòng" là `ghost`.
- Ô tự điền của Chrome bị phủ lại bằng bóng đổ bên trong (`:-webkit-autofill` trong `theme.css`)
  — nếu không, Chrome tô nền vàng nhạt và phá vỡ cả hai thế giới màu.
- Trên mobile, form đứng trước các thẻ thông tin; trên desktop, thông tin ở cột phải.

### Phòng chờ — nền ca cao

- Nền `night`, cùng ngôn ngữ với booth. Header dùng `ghost-dark` pill, mã phòng bằng mono.
- Mỗi người là một ô **3:4** — tỷ lệ của ảnh chân dung, không phải 16:9 của video call. Ảnh được
  cắt ở **42 % chiều cao** để khuôn mặt nằm ở một phần ba trên, giống ống kính chân dung thật.
- Video của chính mình lật gương (`scaleX(-1)`); video người khác thì không.
- Lưới ô co theo số người: một mình thì ô rộng tối đa 380 px và canh giữa, hai người 760 px,
  đông hơn thì chia cột — không bao giờ để một ô lẻ loi 250 px giữa cột trống.
- Nhãn tên dùng sans 11 px đậm vừa; huy hiệu chủ phòng và trạng thái sẵn sàng dùng mono 9 px
  in hoa. Trạng thái sẵn sàng là **chữ**, không phải chấm màu.

### Bảng điều khiển của chủ phòng

- Chế độ ghép và bố cục/bối cảnh nằm trong các thẻ `night-2` riêng, có đường kẻ phân cách;
  không dùng "box soup" với hàng chục viền khác nhau.
- Chọn chế độ: pill `accent-lift` đặc với chữ `ink`. Chọn bố cục/bối cảnh: viền
  `accent-lift` + nền `accent-lift/15`, chữ `night-ink`.
- `select` phim dùng nền `night`, viền `line-night`, chữ `night-ink`; toàn bộ `option` cũng
  tối để không lóe trắng khi mở.
- Nút "Sẵn sàng" là pill `accent-lift`; nút đồng thuận là `sage-soft`; nút chụp nhóm là
  `light` và chuyển sang trạng thái viền mờ khi chưa đủ điều kiện.

### Ba bố cục ảnh nhóm

Bố cục là dữ liệu (`GROUP_LAYOUTS`), không phải code riêng cho từng mẫu:

| Id | Kích thước | Số lần chụp | Hình dáng tấm | Cảm giác |
| --- | --- | --- | --- | --- |
| `studio` | 2400 × 1500 | 1 | vòm (`arch`) | Nhóm người đứng trong studio, chồng lớp theo vòng cung |
| `collage` | 2000 × 2000 | 1 | chữ nhật | Ghép lớp tự do, nghiêng nhẹ, giống bảng ảnh dán tường |
| `strip` | 1200 × 900 | 3 | chữ nhật | Ba nhịp như strip photobooth, mỗi nhịp một lần chụp đồng bộ |

### Hai chế độ ghép

| Chế độ | Kết quả | Ghi chú |
| --- | --- | --- |
| Ghép khung | Mỗi người một tấm mềm mép, chồng lớp theo vòng cung | Mặc định; không tải thêm gì |
| Studio ảo | Người được tách nền, đặt lên bối cảnh chung, có bóng đổ | Tải mô hình ~15 MB ở lần đầu |

Khi chọn studio, khối chọn bố cục được thay bằng **bốn bối cảnh**: phông liền, ánh cửa sổ, đêm
xanh, giấy sáng.

**Trạng thái mô hình là chữ, không phải spinner.** Bốn trạng thái — chưa tải, đang tải, sẵn
sàng, không chạy được — hiện bằng một dòng chữ nhỏ dưới nút. Trạng thái "không chạy được" dùng
màu `accent-lift` và `role="alert"`.

Điểm khiến ảnh không giống "lưới video": các tấm **chồng lên nhau theo vòng cung**, người ở giữa
cao và lớn hơn một chút, hai đầu thấp dần và nghiêng ra ngoài. Mép tấm được làm mờ (`feather`)
để không có đường cắt cứng giữa các tấm.

### Khung ngắm studio

Khung ngắm chiếm toàn bộ bề ngang cột trái, tỉ lệ **8 : 5** — đúng tỉ lệ tấm ảnh cuối, nên người
dùng thấy được mình có bị cắt đầu hay không.

| Thành phần | Quy ước | Vì sao |
| --- | --- | --- |
| Chọn người | Chip chữ, `aria-pressed`, mặc định chọn chính mình | Bấm vào canvas là vùng chạm không có nhãn, không dùng được bằng bàn phím |
| Thanh trượt | Dùng `input[type=range]` toàn cục (tay nắm đổi sang `accent-lift` trên nền tối) | Một thành phần, một dáng, một chỗ bảo trì |
| Chỗ trống | Bóng người mờ (đầu + thân) đúng vị trí và cỡ | Chấm tròn không nói được gì về việc bị che hay bị cắt đầu |

### Thanh trượt phối sáng

Nằm ngay dưới lưới chọn bối cảnh, chỉ hiện với chủ phòng (người khác không đổi được thiết lập
của phòng). Dùng lại `input[type=range]` toàn cục — không thêm kiểu mới.

| Thành phần | Quy ước | Vì sao |
| --- | --- | --- |
| Nhãn | `label-sm` bên trái, giá trị `font-mono` bên phải | Con số phải đọc được như số đo, không như trang trí |
| Bước nhảy | 5 % | Từng 1 % là 100 nấc, không ai phân biệt được bằng mắt trên ảnh nhỏ |
| Trạng thái 0 % | Đổi sang câu "Đang tắt — mỗi người giữ nguyên màu từng máy" | Nói rõ 0 không phải "hỏng", mà là lựa chọn giữ ảnh gốc |

### Cảnh báo bị cắt khung

Một dòng chữ trong thân khung ngắm, không phải hộp thoại: người dùng đang nhìn chính khung
ngắm, nên cảnh báo phải nằm ngay dưới nó.

| Thành phần | Quy ước | Vì sao |
| --- | --- | --- |
| Kiểu | `role="status"`, viền `accent-lift/40`, nền `accent-lift/10` | Sắc nhấn dùng cho việc cần chú ý, không dùng cho lỗi chặn |
| Nội dung | Nêu **tên người** bị cắt, kèm việc cần làm | "Có người bị cắt" không giúp ai sửa được gì |
| Không chặn | Vẫn cho bấm chụp | Người dùng có quyền chọn một bố cục cận cảnh dù biết chân bị cắt |

### Lớp phủ đếm ngược

- Số đếm ngược dùng Fraunces cỡ lớn, cùng kiểu với booth.
- Nền phủ `night/78` kèm `backdrop-blur(3px)` để chữ vẫn đọc được trên mọi khung hình video.
- Vùng đếm ngược có `aria-live="assertive"` — khác toast (`polite`) — vì mốc thời gian quan trọng.

### Panel kết quả

- Ảnh nhóm là phần tử lớn nhất trên màn hình (`max-height: 74vh`), không bị cắt bởi khung cuộn.
- Dưới ảnh là một dòng metadata mono có `tabular-nums`: kích thước pixel · dung lượng tệp.
- Bốn hành động theo thứ tự ưu tiên: **Tải về** (`light`), **Chia sẻ** và **Lưu vào Kỷ niệm**
  (`ghost-dark`), **Chụp lại** (`quiet` — hành động phá huỷ nhẹ nên đứng cuối).
- Nếu thiếu khung của ai đó, cảnh báo bằng chữ ngay trên hàng nút (viền `accent-lift/40`),
  liệt kê tên từng người — không giấu vào tooltip.

---

## 11. Nguyên tắc hình ảnh

- Ảnh luôn được render qua engine thật, không dùng ảnh chụp màn hình hay ảnh dàn dựng.
- Không có ảnh placeholder xám hay icon "image" thay cho ảnh thật trong sản phẩm hoàn chỉnh.
- Khung ảnh trống hiển thị màu giấy của template cộng một dấu cộng mảnh — trung thực về việc
  chưa có ảnh.
- Landing trình bày ảnh như **bản in trên bàn**: dải 4 khung và một polaroid chồng lên nhau,
  nghiêng nhẹ, bóng nhuốm nâu. Thư viện khung đặt mọi bản in trên **một đường chân chung**.
- Kỷ niệm là **bức tường ảnh**: mỗi phiên là một bản in có tape, xoay nhẹ; không phải lưới
  thumbnail phẳng.
- Hạt phim và tối góc do pipeline màu sinh ra, không phải lớp phủ CSS (lớp `grain-overlay` chỉ
  dùng cho bề mặt UI, opacity ≤ 0,07).
- Không watermark lên ảnh người dùng.

---

## 12. Điều không làm

- Không gradient tím–xanh, không glassmorphism, không đổ bóng nhiều lớp, không viền phát sáng.
  Blur chỉ dùng cho header dính, overlay hộp thoại và scrim video.
- Không emoji làm icon chức năng.
- Không animation tự chạy quá 1 vòng ngoài marquee.
- Không bo tròn mọi thứ thành "card".
- Không viết mã màu trong component. Cần màu mới → thêm token, không thêm `#hex`.
- Không dùng font không phủ tiếng Việt cho bất kỳ lớp chữ nào.
- Không số liệu giả: không "10.000 người dùng", không đánh giá 5 sao, không logo đối tác.
- Không quảng cáo 4K hay 300 DPI nếu template không khai báo kích thước in tương ứng.

---

## 13. Quản trị token

Thứ tự áp dụng khi cần một màu mới:

1. Màu đó đã có vai trò trong bảng chưa? Nếu có, dùng token hiện tại.
2. Nếu chưa, thêm vào `@theme` trong `src/styles/theme.css` với tên theo **vai trò**, không theo
   sắc thái (`night-2`, không phải `brown-800`).
3. Nếu đó là màu nội dung ảnh (dữ liệu người dùng), đặt trong module dữ liệu, không trong theme.
4. Nếu là shadow, thêm token `shadow-*` thay vì viết `shadow-[...]` trong component.
5. Chạy `node scripts/palette-check.mjs` nếu cặp màu mới có chữ — script thoát lỗi nếu dưới ngưỡng.

Bảng đổi tên từ hệ cũ (đã hoàn tất, giữ lại để đọc lịch sử):

| Cũ | Mới |
| --- | --- |
| `ivory` | `paper` (nền) / `night-ink` (chữ trên nền tối) |
| `obsidian` | `night` (nền) / `ink` (chữ trên nền sáng) |
| `vermilion` | `accent` (nền sáng) / `accent-lift` (nền tối) |
| `paper` (`#FFFFFF`) | `card` |
| `ink-80` / `ink-60` / `ink-40` | `ink` / `ink-2` / `ink-3` |
| `silver`, `ivory-70`, `ivory-40` | Xoá — không nơi nào dùng |
| `blush` | Xoá — trùng giá trị với `rose` và không còn nơi dùng |
| `--rule-light` / `--rule-dark` | `--color-line` / `--color-line-night` |

Công cụ hỗ trợ (không chạy trong CI):

| Script | Việc |
| --- | --- |
| `scripts/palette-check.mjs` | Đo tương phản toàn bộ cặp màu, thoát lỗi nếu trượt |
| `scripts/visual-audit.mjs` | Chụp 5 màn hình × 3 kích thước × 2 ngôn ngữ |
| `scripts/landing-sections.mjs` | Chụp từng khối trang chủ ở cỡ đọc được |
| `scripts/room-shot.mjs` | Tạo phòng thật rồi chụp phòng chờ |
| `scripts/studio-shot.mjs` | Nạp ảnh mẫu, chụp từng tab panel và hộp thoại xuất |
| `scripts/build-icons.mjs` | Sinh lại icon PWA từ `favicon.svg` |
| `scripts/font-probe.mjs` | Kiểm tra font có thật sự phủ ký tự tiếng Việt |
