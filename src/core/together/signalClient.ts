import type { ClientMessage, ServerMessage } from '../../../shared/protocol.ts';

/**
 * Kết nối tới signaling server.
 *
 * Nhiệm vụ: giữ một WebSocket sống, tự kết nối lại, và ước lượng lệch đồng hồ
 * giữa máy này với server. Lệch đồng hồ là cơ sở để mọi người chụp đúng cùng
 * một khoảnh khắc — nếu không có nó, mỗi máy sẽ hiểu `targetAt` theo giờ riêng.
 */

export type SignalStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'failed';

export interface SignalClientOptions {
  onMessage: (message: ServerMessage) => void;
  onStatus: (status: SignalStatus) => void;
  /** Được gọi sau khi kết nối lại thành công, trước khi gửi resume. */
  onReconnected?: () => void;
}

interface Session {
  roomId: string;
  peerId: string;
  token: string;
}

const PING_INTERVAL_MS = 5_000;
const MAX_BACKOFF_MS = 8_000;

function socketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/rtc`;
}

export class SignalClient {
  private socket: WebSocket | null = null;
  private status: SignalStatus = 'idle';
  private session: Session | null = null;
  private attempts = 0;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingId = 0;
  private offset = 0;
  private bestRtt = Number.POSITIVE_INFINITY;
  private disposed = false;
  private shouldReconnect = false;
  private pending: ClientMessage[] = [];

  constructor(private readonly options: SignalClientOptions) {}

  get currentStatus(): SignalStatus {
    return this.status;
  }

  /** Lệch đồng hồ ước lượng: serverTime − localTime. */
  get clockOffset(): number {
    return this.offset;
  }

  get rtt(): number {
    return Number.isFinite(this.bestRtt) ? this.bestRtt : 0;
  }

  serverNow(): number {
    return Date.now() + this.offset;
  }

  connect(): void {
    if (this.disposed || this.socket) return;
    this.shouldReconnect = true;
    this.setStatus(this.attempts === 0 ? 'connecting' : 'reconnecting');

    const socket = new WebSocket(socketUrl());
    this.socket = socket;

    socket.onopen = () => {
      this.attempts = 0;
      this.setStatus('open');
      this.startPinging();
      if (this.session) {
        this.options.onReconnected?.();
        this.send({
          type: 'resume',
          roomId: this.session.roomId,
          peerId: this.session.peerId,
          token: this.session.token,
        });
      }
      for (const message of this.pending.splice(0)) this.send(message);
    };

    socket.onmessage = (event) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }
      if (message.type === 'pong') {
        this.applyClockSample(message.t0, message.serverTime);
        return;
      }
      if (message.type === 'welcome') {
        this.session = {
          roomId: message.roomId,
          peerId: message.selfId,
          token: message.token,
        };
      }
      if (message.type === 'closed') {
        this.shouldReconnect = false;
        this.session = null;
      }
      this.options.onMessage(message);
    };

    socket.onclose = () => {
      this.stopPinging();
      this.socket = null;
      if (this.disposed || !this.shouldReconnect) {
        this.setStatus('failed');
        return;
      }
      this.scheduleReconnect();
    };

    socket.onerror = () => {
      // onclose sẽ lo phần kết nối lại; ở đây chỉ cần tránh im lặng.
      if (this.status === 'connecting') this.setStatus('reconnecting');
    };
  }

  private scheduleReconnect(): void {
    this.attempts += 1;
    this.setStatus('reconnecting');
    const delay = Math.min(MAX_BACKOFF_MS, 400 * 2 ** Math.min(this.attempts, 5));
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private setStatus(status: SignalStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.options.onStatus(status);
  }

  send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
      return;
    }
    // Giữ lại tin nhắn để gửi ngay khi kết nối lại (tối đa 20 tin).
    if (message.type === 'ping' || message.type === 'presence') return;
    this.pending.push(message);
    if (this.pending.length > 20) this.pending.shift();
  }

  /** Quên phiên hiện tại — dùng khi người dùng chủ động rời phòng. */
  clearSession(): void {
    this.session = null;
    this.pending = [];
  }

  private startPinging(): void {
    this.stopPinging();
    const ping = () => {
      this.pingId += 1;
      this.send({ type: 'ping', id: this.pingId, t0: Date.now() });
    };
    ping();
    this.pingTimer = setInterval(ping, PING_INTERVAL_MS);
  }

  private stopPinging(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  /**
   * Ước lượng lệch đồng hồ từ một mẫu ping.
   * Chỉ giữ mẫu có RTT nhỏ nhất trong cửa sổ gần đây — mẫu RTT thấp ít sai số hơn.
   */
  private applyClockSample(t0: number, serverTime: number): void {
    const rtt = Date.now() - t0;
    if (rtt < 0) return;
    if (rtt <= this.bestRtt * 1.15 || !Number.isFinite(this.bestRtt)) {
      this.bestRtt = rtt;
      this.offset = serverTime - (t0 + rtt / 2);
    } else {
      // Vẫn cho RTT cũ "già đi" để mẫu tốt hơn có cơ hội thay thế.
      this.bestRtt *= 1.02;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.shouldReconnect = false;
    this.stopPinging();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.socket?.close();
    this.socket = null;
    this.setStatus('idle');
  }
}
