import { formatNumber } from '../../i18n';
import type { Locale } from '../../i18n';
import type { Template } from '../templates/types';

export type ExportFormat = 'png' | 'jpeg' | 'webp';

export interface ExportRequest {
  format: ExportFormat;
  /** Bề rộng đầu ra, px. Chiều cao suy ra từ tỷ lệ template. */
  width: number;
  /** 0..1, chỉ áp dụng cho jpeg/webp. */
  quality?: number;
}

export const FORMAT_MIME: Record<ExportFormat, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export const FORMAT_EXTENSION: Record<ExportFormat, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
};

export const FORMAT_LABEL: Record<ExportFormat, string> = {
  png: 'PNG',
  jpeg: 'JPEG',
  webp: 'WebP',
};

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('This browser could not create an image file from the canvas.'));
      },
      type,
      quality,
    );
  });
}

/** Kiểm tra trình duyệt có thực sự mã hoá được định dạng hay không. */
export async function supportsFormat(format: ExportFormat): Promise<boolean> {
  if (format === 'png' || format === 'jpeg') return true;
  if (typeof document === 'undefined') return false;
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 2;
  try {
    const blob = await canvasToBlob(canvas, FORMAT_MIME[format], 0.8);
    return blob.type === FORMAT_MIME[format];
  } catch {
    return false;
  }
}

export async function encodeCanvas(
  canvas: HTMLCanvasElement,
  request: ExportRequest,
): Promise<Blob> {
  const mime = FORMAT_MIME[request.format];
  const quality =
    request.format === 'png' ? undefined : Math.min(1, Math.max(0.4, request.quality ?? 0.92));
  const blob = await canvasToBlob(canvas, mime, quality);

  // Một số trình duyệt âm thầm trả về PNG khi không hỗ trợ WebP.
  if (request.format !== 'png' && blob.type !== mime) {
    throw new Error(
      `This browser cannot export ${FORMAT_LABEL[request.format]}. Choose PNG or JPEG instead.`,
    );
  }
  return blob;
}

export interface PrintInfo {
  widthIn: number;
  heightIn: number;
  dpi: number;
}

/**
 * Thông số in thực tế của ảnh xuất.
 * Trả về null khi template không khai báo kích thước in — không suy đoán DPI.
 */
export function computePrintInfo(template: Template, outputWidth: number): PrintInfo | null {
  if (!template.printSize) return null;
  const { widthIn, heightIn } = template.printSize;
  if (widthIn <= 0) return null;
  return {
    widthIn,
    heightIn,
    dpi: Math.round(outputWidth / widthIn),
  };
}

export function buildFilename(
  template: Template,
  format: ExportFormat,
  date = new Date(),
): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}`;
  return `snapora-${template.id}-${stamp}.${FORMAT_EXTENSION[format]}`;
}

/**
 * Ghi độ phân giải in vào header JFIF của JPEG.
 *
 * `canvas.toBlob` luôn ghi 72 DPI, nên hộp thoại in sẽ mặc định sai kích thước.
 * Hàm này chỉnh lại trường density để tệp in ra đúng khổ — không thay đổi pixel.
 * Nếu tệp không có APP0/JFIF thì trả về nguyên bản.
 */
async function blobToBytes(blob: Blob): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  // Dự phòng cho môi trường cũ chưa có Blob.arrayBuffer.
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Không đọc được blob.'));
    reader.readAsArrayBuffer(blob);
  });
}

export async function applyJpegDensity(blob: Blob, dpi: number): Promise<Blob> {
  if (!Number.isFinite(dpi) || dpi <= 0 || dpi > 1200) return blob;

  const buffer = await blobToBytes(blob);
  if (buffer.length < 20 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return blob;

  let offset = 2;
  while (offset + 4 < buffer.length) {
    if (buffer[offset] !== 0xff) return blob;
    const marker = buffer[offset + 1] ?? 0;
    const length = ((buffer[offset + 2] ?? 0) << 8) | (buffer[offset + 3] ?? 0);
    if (length < 2) return blob;

    if (marker === 0xe0) {
      const identifier = String.fromCharCode(
        buffer[offset + 4] ?? 0,
        buffer[offset + 5] ?? 0,
        buffer[offset + 6] ?? 0,
        buffer[offset + 7] ?? 0,
        buffer[offset + 8] ?? 0,
      );
      if (identifier !== 'JFIF\0') return blob;

      const unitsIndex = offset + 11;
      const rounded = Math.round(dpi);
      buffer[unitsIndex] = 1; // 1 = pixel per inch
      buffer[unitsIndex + 1] = (rounded >> 8) & 0xff;
      buffer[unitsIndex + 2] = rounded & 0xff;
      buffer[unitsIndex + 3] = (rounded >> 8) & 0xff;
      buffer[unitsIndex + 4] = rounded & 0xff;

      return new Blob([buffer], { type: 'image/jpeg' });
    }

    // APP0 luôn đứng ngay sau SOI ở JPEG do canvas tạo ra.
    if (marker !== 0xe0) return blob;
    offset += 2 + length;
  }

  return blob;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Thu hồi sau khi trình duyệt kịp bắt đầu tải.
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export type ShareOutcome = 'shared' | 'cancelled' | 'unsupported';

/** Chia sẻ qua Web Share API; trả về 'unsupported' để UI rơi về tải xuống. */
export async function shareBlob(
  blob: Blob,
  filename: string,
  title: string,
  text: string,
): Promise<ShareOutcome> {
  const file = new File([blob], filename, { type: blob.type });
  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
    share?: (data: ShareData) => Promise<void>;
  };

  if (typeof nav.share !== 'function') return 'unsupported';
  const payload: ShareData = { files: [file], title, text };
  if (typeof nav.canShare === 'function' && !nav.canShare(payload)) return 'unsupported';

  try {
    await nav.share(payload);
    return 'shared';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    return 'unsupported';
  }
}

/**
 * Kích thước tệp dễ đọc.
 *
 * Khi có `locale`, phần số được định dạng theo ngôn ngữ đang chọn (dấu thập phân
 * của tiếng Việt là dấu phẩy). Không truyền locale thì giữ dạng ASCII ổn định
 * cho log và kiểm thử.
 */
export function formatBytes(bytes: number, locale?: Locale): string {
  if (bytes < 1024) return `${bytes} B`;
  const round = (value: number, digits: number) =>
    locale
      ? formatNumber(locale, value, {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        })
      : value.toFixed(digits);

  if (bytes < 1024 * 1024) return `${round(bytes / 1024, 0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${round(bytes / (1024 * 1024), 1)} MB`;
  return `${round(bytes / (1024 * 1024 * 1024), 1)} GB`;
}
