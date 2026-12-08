/**
 * Mã hoá video từ các khung canvas đã render sẵn.
 *
 * Chỉ công bố định dạng khi `MediaRecorder` thật sự báo hỗ trợ và khi đã mã hoá
 * xong. Không ghi âm: luồng chỉ có video từ canvas, microphone không bao giờ
 * được yêu cầu. Khung được đẩy theo nhịp thật của recorder để thời lượng file
 * khớp với số khung đã tạo.
 */

export interface VideoFormat {
  mimeType: string;
  extension: string;
  label: string;
}

const CANDIDATES: readonly VideoFormat[] = [
  { mimeType: 'video/webm;codecs=vp9', extension: 'webm', label: 'WebM VP9' },
  { mimeType: 'video/webm;codecs=vp8', extension: 'webm', label: 'WebM VP8' },
  { mimeType: 'video/webm', extension: 'webm', label: 'WebM' },
  { mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4', label: 'MP4 H.264' },
  { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
];

/** Danh sách định dạng có thể mã hoá thật trên trình duyệt hiện tại. */
export function supportedVideoFormats(): VideoFormat[] {
  if (typeof MediaRecorder === 'undefined') return [];
  return CANDIDATES.filter((format) => {
    try {
      return MediaRecorder.isTypeSupported(format.mimeType);
    } catch {
      return false;
    }
  });
}

/** Mã hoá các khung thành video. Trả về `null` nếu định dạng không chạy được. */
export async function encodeVideo(
  canvases: readonly HTMLCanvasElement[],
  fps: number,
  format: VideoFormat,
): Promise<Blob | null> {
  const first = canvases[0];
  if (!first || !supportedVideoFormats().some((item) => item.mimeType === format.mimeType)) {
    return null;
  }

  const ctx = first.getContext('2d');
  if (!ctx || typeof first.captureStream !== 'function') return null;

  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  const chunks: BlobPart[] = [];

  try {
    stream = first.captureStream(fps);
    recorder = new MediaRecorder(stream, {
      mimeType: format.mimeType,
      videoBitsPerSecond: 2_500_000,
    });

    const done = new Promise<Blob | null>((resolve) => {
      recorder?.addEventListener('dataavailable', (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      });
      recorder?.addEventListener('stop', () => {
        // Một bản ghi ngắn của khung đơn sắc có thể chỉ vài trăm byte nhưng vẫn
        // giải mã được. Không dùng ngưỡng 1 KB tuỳ tiện để từ chối ảnh thật.
        const blob = new Blob(chunks, { type: format.mimeType });
        resolve(blob.size > 0 ? blob : null);
      }, { once: true });
      recorder?.addEventListener('error', () => resolve(null), { once: true });
    });

    recorder.start();
    for (const canvas of canvases) {
      if (canvas.width !== first.width || canvas.height !== first.height) continue;
      ctx.drawImage(canvas, 0, 0);
      await new Promise<void>((resolve) => setTimeout(resolve, 1000 / fps));
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 1000 / fps));
    if (recorder.state !== 'inactive') recorder.stop();
    return await done;
  } catch {
    return null;
  } finally {
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    stream?.getTracks().forEach((track) => track.stop());
  }
}
