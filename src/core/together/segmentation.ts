/**
 * Tách người khỏi nền, chạy trên thiết bị.
 *
 * Đây là thứ biến "năm ô video" thành "năm người trong cùng một studio": muốn
 * đặt ai đó vào một bối cảnh chung thì trước hết phải bỏ được căn phòng của họ.
 *
 * Ba quyết định quan trọng:
 *
 * 1. **Chạy tại máy, không gửi ảnh đi đâu.** Mô hình tải về một lần rồi xử lý
 *    cục bộ. Không có khung hình nào rời khỏi thiết bị để tách nền.
 * 2. **Tải theo nhu cầu.** Bộ chạy WebAssembly khoảng 15 MB — quá nặng để nhét
 *    vào gói chính. Chỉ tải khi người dùng thật sự chọn chế độ studio.
 * 3. **Không đổi khuôn mặt.** Mô hình chỉ trả về xác suất "điểm này là người".
 *    Không có bước nào làm mịn da, đổi nét mặt hay thay đổi danh tính.
 */

/** Đường dẫn tài nguyên, tự phục vụ từ `public/mediapipe`. */
const WASM_PATH = '/mediapipe/wasm';
const MODEL_PATH = '/mediapipe/models/selfie_segmenter.tflite';

/** Dung lượng ước tính phải tải ở lần dùng đầu — hiện cho người dùng biết. */
export const SEGMENTATION_DOWNLOAD_BYTES = 15_200_000;

export interface AlphaMask {
  /** Xác suất "là người" cho từng điểm, 0..1, kích thước `width × height`. */
  data: Float32Array;
  width: number;
  height: number;
}

interface SegmenterLike {
  segment: (input: CanvasImageSource) => { confidenceMasks?: { getAsFloat32Array(): Float32Array; width: number; height: number }[] };
  close: () => void;
}

let loading: Promise<SegmenterLike | null> | null = null;
let segmenter: SegmenterLike | null = null;
let unavailable = false;

/**
 * Nạp mô hình. Trả `null` nếu trình duyệt không chạy được (thiếu WebAssembly,
 * mạng chặn, hoặc máy quá yếu) — bên gọi phải có phương án dự phòng.
 */
async function createSegmenter(): Promise<SegmenterLike | null> {
  if (typeof WebAssembly === 'undefined') return null;
  try {
    const vision = await import('@mediapipe/tasks-vision');
    const fileset = await vision.FilesetResolver.forVisionTasks(WASM_PATH);

    const options = {
      baseOptions: {
        modelAssetPath: MODEL_PATH,
        // GPU nhanh hơn nhiều; CPU là lưới an toàn cho máy không có WebGL2.
        delegate: 'GPU' as const,
      },
      runningMode: 'IMAGE' as const,
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    };

    try {
      return (await vision.ImageSegmenter.createFromOptions(fileset, options)) as SegmenterLike;
    } catch {
      return (await vision.ImageSegmenter.createFromOptions(fileset, {
        ...options,
        baseOptions: { ...options.baseOptions, delegate: 'CPU' as const },
      })) as SegmenterLike;
    }
  } catch {
    unavailable = true;
    return null;
  }
}

/** Bắt đầu tải mô hình (gọi sớm để người dùng không phải chờ lúc bấm chụp). */
export function warmSegmentation(): Promise<boolean> {
  if (unavailable) return Promise.resolve(false);
  if (segmenter) return Promise.resolve(true);
  if (!loading) {
    loading = createSegmenter().then((value) => {
      segmenter = value;
      if (!value) unavailable = true;
      return value;
    });
  }
  return loading.then((value) => value !== null);
}

/**
 * Tách nền một khung hình.
 *
 * Trả về mặt nạ ở độ phân giải của mô hình (256×256). Bên ghép ảnh phủ mặt nạ
 * này lên khung gốc và làm mềm mép, nên không cần mặt nạ độ phân giải đầy đủ.
 */
export async function segmentPerson(source: CanvasImageSource): Promise<AlphaMask | null> {
  if (unavailable) return null;
  if (!segmenter) {
    const ok = await warmSegmentation();
    if (!ok) return null;
  }

  try {
    const result = (segmenter as SegmenterLike).segment(source);
    const masks = result.confidenceMasks ?? [];
    // selfie_segmenter trả hai lớp: 0 là nền, 1 mới là người. Đọc nhầm lớp 0
    // cho kết quả "thành công giả": ảnh vẫn có người nhưng phòng và cỏ cũng
    // được giữ lại toàn bộ. Các mô hình chỉ có một lớp thì vẫn dùng lớp 0.
    const mask = masks.length > 1 ? masks[1] : masks[0];
    if (!mask) return null;
    return {
      data: mask.getAsFloat32Array(),
      width: mask.width,
      height: mask.height,
    };
  } catch {
    // Một khung lỗi không được làm hỏng cả lượt chụp: bên gọi sẽ dùng khung có viền.
    return null;
  }
}

/** Đã sẵn sàng chưa (mô hình đã nạp xong). */
export function segmentationReady(): boolean {
  return segmenter !== null;
}

/** Trình duyệt này có khả năng chạy mô hình không. */
export function segmentationSupported(): boolean {
  return !unavailable && typeof WebAssembly !== 'undefined';
}

/** Giải phóng bộ nhớ mô hình (khi rời phòng). */
export function disposeSegmentation(): void {
  try {
    segmenter?.close();
  } catch {
    // Đóng mô hình đã hỏng không ảnh hưởng gì.
  }
  segmenter = null;
  loading = null;
}
