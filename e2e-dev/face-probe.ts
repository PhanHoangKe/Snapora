import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';

/**
 * In số thô của bộ dò mặt để quyết định có dùng được hay không.
 *
 * Ba cách hiểu toạ độ được in cùng lúc, vì lần thử trước thất bại đúng ở chỗ
 * này: hộp 335×190 (rộng hơn cao) không phải mặt người, mà là dấu hiệu đọc sai
 * không gian toạ độ. Không đoán — in hết ra rồi so.
 */

export interface ProbeResult {
  imageWidth: number;
  imageHeight: number;
  /** Lần chạy 1 và 2 trên cùng ảnh — phải giống nhau, nếu không thì không dùng được. */
  run1: ProbeBox[];
  run2: ProbeBox[];
  /** Hộp dò được trên ảnh đã thu nhỏ, để xem mô hình có phụ thuộc cỡ ảnh không. */
  scaled: ProbeBox[];
}

interface ProbeBox {
  score: number;
  originX: number;
  originY: number;
  width: number;
  height: number;
  /** Tỉ lệ so với kích thước ảnh đưa vào — để biết hộp có bị trả về theo chuẩn hoá 0..1 không. */
  normX: number;
  normY: number;
  normW: number;
  normH: number;
  /** Nếu hộp thật ra là toạ độ chuẩn hoá nhân nhầm với kích thước ảnh. */
  asNormalizedW: number;
  asNormalizedH: number;
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image-load-failed'));
    image.src = dataUrl;
  });
}

function toCanvas(image: HTMLImageElement, maxWidth?: number): HTMLCanvasElement {
  const scale = maxWidth ? Math.min(1, maxWidth / image.naturalWidth) : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function probeFace(
  sources: { label: string; dataUrl: string }[],
): Promise<ProbeResult[]> {
  const fileset = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
  const detector = await FaceDetector.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: '/mediapipe/models/blaze_face_short_range.tflite',
      delegate: 'CPU',
    },
    runningMode: 'IMAGE',
    minDetectionConfidence: 0.3,
  });

  const out: ProbeResult[] = [];

  const read = (canvas: HTMLCanvasElement): ProbeBox[] => {
    const result = detector.detect(canvas);
    const w = canvas.width;
    const h = canvas.height;
    return result.detections.flatMap((detection): ProbeBox[] => {
      const box = detection.boundingBox;
      if (!box) return [];
      const score = detection.categories[0]?.score ?? 0;
      return [{
        score: Number(score.toFixed(3)),
        originX: box.originX,
        originY: box.originY,
        width: box.width,
        height: box.height,
        normX: Number((box.originX / w).toFixed(4)),
        normY: Number((box.originY / h).toFixed(4)),
        normW: Number((box.width / w).toFixed(4)),
        normH: Number((box.height / h).toFixed(4)),
        asNormalizedW: Number((box.width * w).toFixed(1)),
        asNormalizedH: Number((box.height * h).toFixed(1)),
      }];
    });
  };

  for (const source of sources) {
    const image = await loadImage(source.dataUrl);
    const full = toCanvas(image);
    const small = toCanvas(image, 640);
    out.push({
      imageWidth: full.width,
      imageHeight: full.height,
      run1: read(full),
      run2: read(full),
      scaled: read(small),
    });
  }

  detector.close();
  return out;
}
