/**
 * Quản lý camera.
 *
 * Nguyên tắc: mọi tài nguyên (MediaStream, track, timer) đều có chủ sở hữu rõ ràng
 * và được giải phóng trong `stop()`/`dispose()`. Không giữ camera chạy ngoài phạm vi
 * màn hình chụp.
 */

import type { MessageKey } from '../../i18n';
import { AppError } from '../errors';

export type CameraStatus = 'idle' | 'requesting' | 'active' | 'denied' | 'unavailable' | 'error';

export interface CameraDevice {
  deviceId: string;
  label: string;
  facing: 'user' | 'environment' | 'unknown';
}

export interface CameraState {
  status: CameraStatus;
  devices: CameraDevice[];
  activeDeviceId: string | null;
  /** Khoá dịch của lỗi gần nhất — UI dịch theo ngôn ngữ đang chọn. */
  errorKey: MessageKey | null;
  resolution: { width: number; height: number } | null;
}

export interface CapturedPhoto {
  blob: Blob;
  width: number;
  height: number;
  mirrored: boolean;
}

/** Giới hạn cạnh dài của ảnh chụp — đủ cho in 4×6 ở 300 DPI, không làm phình bộ nhớ. */
const MAX_CAPTURE_EDGE = 1600;
const JPEG_QUALITY = 0.94;

const INITIAL_STATE: CameraState = {
  status: 'idle',
  devices: [],
  activeDeviceId: null,
  errorKey: null,
  resolution: null,
};

export class CameraController {
  private stream: MediaStream | null = null;
  private state: CameraState = { ...INITIAL_STATE };
  private listeners = new Set<(state: CameraState) => void>();
  private requestToken = 0;
  private disposed = false;

  constructor(private readonly video: HTMLVideoElement) {}

  getState(): CameraState {
    return this.state;
  }

  /**
   * Luồng camera hiện tại.
   *
   * Dùng để chia sẻ qua WebRTC ở phòng chụp nhóm — nơi cần chính luồng đang phát
   * chứ không phải một khung hình tĩnh.
   */
  get mediaStream(): MediaStream | null {
    return this.stream;
  }

  subscribe(listener: (state: CameraState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<CameraState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener(this.state);
  }

  /** Bật camera. Chỉ gọi từ một hành động chủ động của người dùng. */
  async start(deviceId?: string): Promise<void> {
    if (this.disposed) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.emit({ status: 'unavailable', errorKey: 'error.mediaUnsupported' });
      return;
    }

    // Nếu đang có stream khác, dừng trước để không giữ hai camera cùng lúc.
    this.stopStream();

    const token = ++this.requestToken;
    this.emit({ status: 'requesting', errorKey: null });

    const videoConstraints: MediaTrackConstraints = {
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 30 },
    };

    if (deviceId) {
      videoConstraints.deviceId = { exact: deviceId };
    } else {
      videoConstraints.facingMode = { ideal: 'user' };
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: videoConstraints,
      });
    } catch (error) {
      // Một yêu cầu mới hơn đã thay thế yêu cầu này.
      if (token !== this.requestToken) return;
      const status = classifyError(error);
      const errorKey: MessageKey =
        status === 'denied'
          ? 'error.permissionDenied'
          : status === 'unavailable'
            ? 'error.noCamera'
            : 'error.cameraBusy';
      this.emit({ status, errorKey });
      return;
    }

    if (token !== this.requestToken || this.disposed) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }

    this.stream = stream;
    const track = stream.getVideoTracks()[0] ?? null;

    if (track) {
      track.addEventListener('ended', this.handleTrackEnded);
      track.addEventListener('mute', this.handleTrackEnded);
    }

    this.video.srcObject = stream;
    this.video.muted = true;
    this.video.playsInline = true;

    try {
      await this.video.play();
    } catch {
      // Autoplay có thể bị chặn; người dùng sẽ thấy khung hình khi tương tác.
    }

    const settings = track?.getSettings();
    const activeDeviceId = settings?.deviceId ?? deviceId ?? null;

    this.emit({
      status: 'active',
      errorKey: null,
      activeDeviceId,
      resolution:
        this.video.videoWidth > 0
          ? { width: this.video.videoWidth, height: this.video.videoHeight }
          : null,
    });

    // Danh sách thiết bị chỉ có nhãn sau khi đã được cấp quyền.
    await this.refreshDevices();
  }

  private handleTrackEnded = (): void => {
    if (this.disposed) return;
    this.emit({
      status: 'unavailable',
      errorKey: 'error.cameraDisconnected',
      resolution: null,
    });
  };

  async refreshDevices(): Promise<void> {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const cameras = all
        .filter((device) => device.kind === 'videoinput')
        .map((device, index): CameraDevice => ({
          deviceId: device.deviceId,
          label: device.label || `Camera ${index + 1}`,
          facing: /back|rear|environment/i.test(device.label)
            ? 'environment'
            : /front|user|face/i.test(device.label)
              ? 'user'
              : 'unknown',
        }));
      this.emit({ devices: cameras });
    } catch {
      // Không lấy được danh sách thì vẫn dùng camera hiện tại.
    }
  }

  async switchDevice(deviceId: string): Promise<void> {
    if (deviceId === this.state.activeDeviceId) return;
    await this.start(deviceId);
  }

  private stopStream(): void {
    if (!this.stream) return;
    for (const track of this.stream.getTracks()) {
      track.removeEventListener('ended', this.handleTrackEnded);
      track.removeEventListener('mute', this.handleTrackEnded);
      track.stop();
    }
    this.stream = null;
    if (this.video.srcObject) this.video.srcObject = null;
  }

  /** Tắt camera và giải phóng toàn bộ tài nguyên. */
  stop(): void {
    this.requestToken += 1;
    this.stopStream();
    this.emit({ status: 'idle', resolution: null, activeDeviceId: null });
  }

  /** Chụp một khung hình ở độ phân giải cao nhất mà camera đang cung cấp. */
  async capture(mirrored: boolean): Promise<CapturedPhoto> {
    const sourceWidth = this.video.videoWidth;
    const sourceHeight = this.video.videoHeight;
    if (sourceWidth === 0 || sourceHeight === 0) {
      throw new AppError('error.cameraNotReady');
    }

    const longest = Math.max(sourceWidth, sourceHeight);
    const ratio = Math.min(1, MAX_CAPTURE_EDGE / longest);
    const width = Math.max(1, Math.round(sourceWidth * ratio));
    const height = Math.max(1, Math.round(sourceHeight * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new AppError('error.canvasCreate');

    if (mirrored) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.video, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY);
    });

    // Giải phóng canvas ngay để không tích luỹ bộ nhớ khi chụp nhiều lần.
    canvas.width = 0;
    canvas.height = 0;

    if (!blob) throw new AppError('error.encodeFailed');
    return { blob, width, height, mirrored };
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.listeners.clear();
  }
}

function classifyError(error: unknown): CameraStatus {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return 'denied';
    if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') return 'unavailable';
    if (error.name === 'NotReadableError') return 'unavailable';
  }
  return 'error';
}

/** Kiểm tra môi trường có đủ điều kiện bảo mật để mở camera hay không. */
export function cameraEnvironmentIssue(): MessageKey | null {
  if (typeof window === 'undefined') return null;
  const isSecure =
    window.isSecureContext ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';
  if (!isSecure) return 'error.insecureContext';
  if (!navigator.mediaDevices?.getUserMedia) return 'error.mediaUnsupported';
  return null;
}
