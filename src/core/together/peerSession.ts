/**
 * Kết nối WebRTC dạng lưới (mesh) giữa những người trong phòng.
 *
 * Với tối đa 5 người, lưới đầy đủ là lựa chọn đúng: mỗi cặp có một kết nối
 * riêng, không có máy chủ nào phải chuyển tiếp video. Video đi trực tiếp giữa
 * các trình duyệt, máy chủ Snapora chỉ giữ vai trò tín hiệu.
 *
 * Hai điểm quan trọng:
 *
 * 1. **Không bao giờ đàm phán lại.** Mỗi kết nối tạo sẵn một transceiver video
 *    hai chiều; khi người dùng bật/tắt/đổi camera, ta chỉ `replaceTrack` —
 *    không cần offer/answer mới, nên không có tranh chấp (glare) và không có
 *    khoảng lặng hình ảnh.
 * 2. **Vai trò khởi tạo do id quyết định**, không phải thứ tự vào phòng. Nhờ
 *    vậy hai bên luôn thống nhất ai gửi offer, kể cả khi cả hai cùng vào một lúc.
 */

import type { PeerId, SignalPayload } from '../../../shared/protocol.ts';
import { decodeChunk, FrameReceiver, sendFrame } from './transfer';
import type { FrameMeta, TransferControl } from './transfer';

const DATA_CHANNEL_LABEL = 'snapora-frames';

/** Chờ bao lâu ở trạng thái `disconnected` trước khi khởi động lại ICE. */
const RECOVER_DELAY_MS = 3_500;

export interface RemoteFrame {
  peerId: PeerId;
  shot: number;
  blob: Blob;
  width: number;
  height: number;
}

export interface FrameInfo {
  shot: number;
  width: number;
  height: number;
}

export interface PeerSessionOptions {
  selfId: PeerId;
  sendSignal: (to: PeerId, data: SignalPayload) => void;
  onFrame: (frame: RemoteFrame) => void;
  onStream: (peerId: PeerId, stream: MediaStream | null) => void;
  onStateChange?: (peerId: PeerId, state: RTCPeerConnectionState) => void;
  /** Một bên báo thiếu/hỏng khung của lần chụp này — gửi lại nếu mình có. */
  onFrameRequest?: (shot: number, from: PeerId) => void;
  /** CRC của một khung không khớp: báo để tầng trên xoá khung hỏng và xin lại. */
  onCorrupt?: (peerId: PeerId, shot: number) => void;
  /** Danh sách STUN/TURN lấy từ máy chủ lúc chạy. */
  iceServers: RTCIceServer[];
}

interface Link {
  id: PeerId;
  pc: RTCPeerConnection;
  channel: RTCDataChannel | null;
  sender: RTCRtpSender | null;
  receiver: FrameReceiver;
  pendingIce: RTCIceCandidateInit[];
  remoteReady: boolean;
  transferId: number;
  /** Hẹn giờ khôi phục khi kết nối rơi vào trạng thái `disconnected`. */
  recoverTimer: ReturnType<typeof setTimeout> | null;
}

export class PeerSession {
  private readonly links = new Map<PeerId, Link>();
  private localStream: MediaStream | null = null;
  private closed = false;
  /** Lần chụp đang diễn ra, để biết xin lại khung nào khi có sự cố. */
  private currentShot = -1;

  constructor(private readonly options: PeerSessionOptions) {}

  /** Đánh dấu lần chụp hiện tại — dùng khi cần xin lại khung. */
  setCurrentShot(shot: number): void {
    this.currentShot = shot;
  }

  /** Đồng bộ danh sách thành viên: mở kết nối mới, đóng kết nối thừa. */
  sync(peerIds: readonly PeerId[]): void {
    if (this.closed) return;
    const wanted = new Set(peerIds.filter((id) => id !== this.options.selfId));

    for (const id of wanted) {
      const existing = this.links.get(id);
      if (!existing) {
        this.open(id);
        continue;
      }
      const state = existing.pc.connectionState;
      // Kết nối hỏng thì dựng lại — rẻ hơn nhiều so với việc để người dùng
      // ngồi nhìn một ô video đen mà không biết vì sao.
      if (state === 'failed' || state === 'closed') {
        this.drop(id);
        this.open(id);
      }
    }

    for (const id of [...this.links.keys()]) {
      if (!wanted.has(id)) this.drop(id);
    }
  }

  private open(id: PeerId): void {
    const initiator = this.options.selfId < id;
    const pc = new RTCPeerConnection({ iceServers: this.options.iceServers });
    const link: Link = {
      id,
      pc,
      channel: null,
      sender: null,
      receiver: new FrameReceiver(3, () => {
        // Khung hỏng: tầng trên xoá bản hỏng rồi xin lại đúng khung này.
        this.options.onCorrupt?.(id, this.currentShot);
      }),
      pendingIce: [],
      remoteReady: false,
      transferId: 0,
      recoverTimer: null,
    };
    this.links.set(id, link);

    // Một transceiver duy nhất, dùng cho cả gửi và nhận. Đây là lý do không
    // cần đàm phán lại khi camera bật/tắt.
    const transceiver = pc.addTransceiver('video', { direction: 'sendrecv' });
    link.sender = transceiver.sender;
    const track = this.localStream?.getVideoTracks()[0] ?? null;
    if (track) void transceiver.sender.replaceTrack(track).catch(() => undefined);

    pc.onicecandidate = (event) => {
      if (!event.candidate) return;
      this.options.sendSignal(id, { kind: 'ice', candidate: event.candidate.toJSON() });
    };

    pc.ontrack = (event) => {
      const [stream] = event.streams;
      this.options.onStream(id, stream ?? new MediaStream([event.track]));
    };

    pc.onconnectionstatechange = () => {
      this.options.onStateChange?.(id, pc.connectionState);
      this.scheduleRecovery(link);
    };

    pc.ondatachannel = (event) => {
      this.attachChannel(link, event.channel);
    };

    if (initiator) {
      this.attachChannel(link, pc.createDataChannel(DATA_CHANNEL_LABEL, { ordered: true }));
      void this.makeOffer(link);
    }
  }

  private attachChannel(link: Link, channel: RTCDataChannel): void {
    link.channel = channel;
    channel.binaryType = 'arraybuffer';

    channel.onmessage = (event: MessageEvent<string | ArrayBuffer>) => {
      if (typeof event.data === 'string') {
        this.handleControl(link, event.data);
        return;
      }
      const chunk = decodeChunk(event.data);
      if (!chunk) return;
      const complete = link.receiver.push(chunk);
      if (!complete) return;
      this.options.onFrame({
        peerId: complete.meta.ownerId ?? link.id,
        shot: complete.meta.shot,
        blob: complete.blob,
        width: complete.meta.width,
        height: complete.meta.height,
      });
    };
  }

  /**
   * Khôi phục kết nối rơi vào `disconnected`.
   *
   * `disconnected` thường tự lành, nhưng có những mạng (chuyển Wi-Fi sang 4G,
   * NAT hết hạn ánh xạ) mà nó đứng yên mãi. Sau một khoảng chờ, bên khởi tạo
   * xin ICE mới; bên còn lại chỉ chờ offer, nên không xảy ra tranh chấp hai
   * offer cùng lúc.
   */
  private scheduleRecovery(link: Link): void {
    const state = link.pc.connectionState;
    if (state === 'connected' || state === 'closed' || state === 'failed') {
      if (link.recoverTimer) clearTimeout(link.recoverTimer);
      link.recoverTimer = null;
      return;
    }
    if (state !== 'disconnected' || link.recoverTimer) return;

    link.recoverTimer = setTimeout(() => {
      link.recoverTimer = null;
      if (link.pc.connectionState !== 'disconnected') return;
      if (this.options.selfId >= link.id) return;
      try {
        link.pc.restartIce();
        void this.makeOffer(link);
      } catch {
        // Trình duyệt không cho khởi động lại: `sync()` sẽ dựng lại kết nối.
      }
    }, RECOVER_DELAY_MS);
  }

  private handleControl(link: Link, raw: string): void {
    let message: TransferControl;
    try {
      message = JSON.parse(raw) as TransferControl;
    } catch {
      return;
    }
    if (message.t === 'meta') link.receiver.expect(message.meta);
    else if (message.t === 'abort') link.receiver.forget(message.transferId);
    else if (message.t === 'request') this.options.onFrameRequest?.(message.shot, link.id);
  }

  private async makeOffer(link: Link): Promise<void> {
    try {
      const offer = await link.pc.createOffer();
      await link.pc.setLocalDescription(offer);
      const sdp = link.pc.localDescription?.sdp;
      if (sdp) this.options.sendSignal(link.id, { kind: 'offer', sdp });
    } catch {
      // Trình duyệt từ chối tạo offer (hiếm). Lần đồng bộ sau sẽ thử lại.
    }
  }

  async handleSignal(from: PeerId, data: SignalPayload): Promise<void> {
    if (this.closed) return;
    let link = this.links.get(from);
    if (!link) {
      this.open(from);
      link = this.links.get(from);
      if (!link) return;
    }

    try {
      if (data.kind === 'offer') {
        await link.pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
        link.remoteReady = true;
        await this.flushIce(link);
        const answer = await link.pc.createAnswer();
        await link.pc.setLocalDescription(answer);
        const sdp = link.pc.localDescription?.sdp;
        if (sdp) this.options.sendSignal(from, { kind: 'answer', sdp });
        return;
      }

      if (data.kind === 'answer') {
        if (!link.pc.signalingState || link.pc.signalingState === 'stable') return;
        await link.pc.setRemoteDescription({ type: 'answer', sdp: data.sdp });
        link.remoteReady = true;
        await this.flushIce(link);
        return;
      }

      if (!link.remoteReady) {
        link.pendingIce.push(data.candidate);
        return;
      }
      await link.pc.addIceCandidate(data.candidate).catch(() => undefined);
    } catch {
      // Tín hiệu tới muộn hoặc sai thứ tự: bỏ qua, kết nối vẫn tự phục hồi.
    }
  }

  private async flushIce(link: Link): Promise<void> {
    const queued = link.pendingIce.splice(0);
    for (const candidate of queued) {
      await link.pc.addIceCandidate(candidate).catch(() => undefined);
    }
  }

  /** Gắn luồng camera cục bộ vào mọi kết nối mà không cần đàm phán lại. */
  setLocalStream(stream: MediaStream | null): void {
    this.localStream = stream;
    const track = stream?.getVideoTracks()[0] ?? null;
    for (const link of this.links.values()) {
      void link.sender?.replaceTrack(track).catch(() => undefined);
    }
  }

  /** Gửi khung hình của mình cho tất cả mọi người trong phòng. */
  async broadcastFrame(blob: Blob, info: FrameInfo): Promise<void> {
    const bytes = await blob.arrayBuffer();
    await Promise.all(
      [...this.links.values()].map((link) =>
        this.sendTo(link, bytes, blob.type, info, this.options.selfId),
      ),
    );
  }

  /** Gửi khung hình của mình cho **một** người — dùng khi họ báo thiếu. */
  async sendFrameTo(peerId: PeerId, blob: Blob, info: FrameInfo & { ownerId?: string }): Promise<void> {
    const link = this.links.get(peerId);
    if (!link) return;
    const bytes = await blob.arrayBuffer();
    await this.sendTo(link, bytes, blob.type, info, info.ownerId ?? this.options.selfId);
  }

  /**
   * Xin mọi người gửi lại khung của lần chụp này.
   *
   * Không có cơ chế này, một khung hỏng hoặc tới muộn sẽ khiến máy nhận ghép ra
   * một tấm khác với phần còn lại của phòng — và người dùng không biết vì sao.
   */
  requestFrame(shot: number): void {
    if (shot < 0) return;
    for (const link of this.links.values()) {
      const channel = link.channel;
      if (!channel || channel.readyState !== 'open') continue;
      try {
        const message: TransferControl = { t: 'request', shot };
        channel.send(JSON.stringify(message));
      } catch {
        // Kênh vừa đóng — lần đồng bộ sau sẽ dựng lại.
      }
    }
  }

  private async sendTo(
    link: Link,
    bytes: ArrayBuffer,
    mime: string,
    info: FrameInfo,
    ownerId: string,
  ): Promise<void> {
    const channel = link.channel;
    if (!channel || channel.readyState !== 'open') return;
    link.transferId += 1;
    const meta: FrameMeta = {
      transferId: link.transferId,
      ownerId,
      shot: info.shot,
      width: info.width,
      height: info.height,
      bytes: bytes.byteLength,
      mime: mime || 'image/jpeg',
      crc: 0,
    };
    try {
      await sendFrame(channel, meta, bytes);
    } catch {
      // Kênh đóng giữa chừng: người nhận sẽ báo thiếu khung.
    }
  }

  /** Trạng thái kết nối tới một thành viên, dùng cho chỉ báo trên giao diện. */
  connectionState(peerId: PeerId): RTCPeerConnectionState | 'none' {
    return this.links.get(peerId)?.pc.connectionState ?? 'none';
  }

  /** Số kết nối đã sẵn sàng truyền dữ liệu. */
  get connectedCount(): number {
    let count = 0;
    for (const link of this.links.values()) {
      if (link.pc.connectionState === 'connected') count += 1;
    }
    return count;
  }

  private drop(id: PeerId): void {
    const link = this.links.get(id);
    if (!link) return;
    this.links.delete(id);
    if (link.recoverTimer) clearTimeout(link.recoverTimer);
    link.receiver.reset();
    try {
      link.channel?.close();
      link.pc.close();
    } catch {
      // Đóng kết nối đã chết có thể ném lỗi — không ảnh hưởng gì.
    }
    this.options.onStream(id, null);
  }

  close(): void {
    this.closed = true;
    for (const id of [...this.links.keys()]) this.drop(id);
    this.localStream = null;
  }
}
