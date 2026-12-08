import {
  MAX_PEERS,
  RESUME_GRACE_MS,
  ROOM_CODE_LENGTH,
  ROOM_IDLE_MS,
  ROOM_MAX_AGE_MS,
  formatRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  randomCode,
} from '../shared/protocol.ts';
import type {
  PeerId,
  PeerInfo,
  SeatAdjust,
  ServerMessage,
  TogetherErrorCode,
} from '../shared/protocol.ts';

/**
 * Sổ đăng ký phòng chụp nhóm.
 *
 * Chỉ giữ trạng thái điều phối (ai đang ở phòng nào, sẵn sàng chưa) — không lưu
 * video, không lưu ảnh, không ghi log nội dung. Phòng tự huỷ theo thời gian nên
 * không có dữ liệu nào tồn tại lâu hơn phiên chụp.
 */

export interface PeerSocket {
  send(message: ServerMessage): void;
  close(): void;
}

export interface RoomPeer {
  id: PeerId;
  name: string;
  /** Bí mật riêng của người tham gia, dùng để giành lại chỗ sau khi mất mạng. */
  token: string;
  socket: PeerSocket;
  host: boolean;
  camera: boolean;
  ready: boolean;
  /** Đồng ý chia sẻ khung hình của chính mình trong lượt chụp. */
  consent: boolean;
  joinedAt: number;
  /** Thứ tự vào phòng, do máy chủ cấp. Dùng để xếp tấm trong ảnh nhóm. */
  seq: number;
  /**
   * Lúc mất kết nối, hoặc `null` nếu đang online.
   *
   * Người mất kết nối **vẫn giữ chỗ** trong `RESUME_GRACE_MS` để có thể giành
   * lại bằng token. Nếu xoá ngay khi socket đóng thì `resume` không bao giờ
   * thành công — token còn đó mà chỗ đã mất.
   */
  offlineSince: number | null;
}

export interface Room {
  id: string;
  hostId: PeerId;
  createdAt: number;
  lastActive: number;
  peers: Map<PeerId, RoomPeer>;
  /** Bộ đếm cấp `seq` cho người vào sau. */
  nextSeq: number;
  /**
   * Chỗ đứng đã chỉnh tay trong ảnh studio.
   *
   * Giữ ở máy chủ vì đây là **trạng thái dùng chung**: người vào sau cần thấy
   * đúng bố cục đã sắp, và người quay lại sau khi rớt mạng cũng vậy.
   */
  seats: Map<PeerId, SeatAdjust>;
}

export type JoinResult =
  | { ok: true; room: Room; peer: RoomPeer; resumed: boolean }
  | { ok: false; code: TogetherErrorCode };

function sanitizeName(input: string): string {
  return input
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

function randomId(length: number): string {
  return randomCode(length).toLowerCase();
}

export function toPeerInfo(peer: RoomPeer): PeerInfo {
  return {
    id: peer.id,
    name: peer.name,
    host: peer.host,
    camera: peer.camera,
    ready: peer.ready,
    consent: peer.consent,
    seq: peer.seq,
  };
}

export class RoomRegistry {
  private readonly rooms = new Map<string, Room>();

  /** Tạo phòng mới và đặt người tạo làm chủ phòng. */
  create(rawName: string, socket: PeerSocket, now = Date.now()): JoinResult {
    const name = sanitizeName(rawName);
    if (!name) return { ok: false, code: 'name-required' };

    let id = randomCode(ROOM_CODE_LENGTH);
    let guard = 0;
    while (this.rooms.has(id) && guard < 1000) {
      id = randomCode(ROOM_CODE_LENGTH);
      guard += 1;
    }

    const peer: RoomPeer = {
      id: randomId(10),
      name,
      token: randomId(24),
      socket,
      host: true,
      camera: false,
      ready: false,
      consent: false,
      joinedAt: now,
      seq: 0,
      offlineSince: null,
    };

    const room: Room = {
      id,
      hostId: peer.id,
      createdAt: now,
      lastActive: now,
      peers: new Map([[peer.id, peer]]),
      nextSeq: 1,
      seats: new Map(),
    };

    this.rooms.set(id, room);
    return { ok: true, room, peer, resumed: false };
  }

  /** Tham gia một phòng đang mở. */
  join(rawCode: string, rawName: string, socket: PeerSocket, now = Date.now()): JoinResult {
    const code = normalizeRoomCode(rawCode);
    if (!isValidRoomCode(code)) return { ok: false, code: 'invalid-code' };

    const name = sanitizeName(rawName);
    if (!name) return { ok: false, code: 'name-required' };

    const room = this.rooms.get(code);
    if (!room) return { ok: false, code: 'room-not-found' };
    if (room.peers.size >= MAX_PEERS) return { ok: false, code: 'room-full' };

    const peer: RoomPeer = {
      id: randomId(10),
      name,
      token: randomId(24),
      socket,
      host: false,
      camera: false,
      ready: false,
      consent: false,
      joinedAt: now,
      seq: room.nextSeq,
      offlineSince: null,
    };
    room.nextSeq += 1;

    room.peers.set(peer.id, peer);
    room.lastActive = now;
    return { ok: true, room, peer, resumed: false };
  }

  /**
   * Giành lại chỗ sau khi mất kết nối.
   * Token phải khớp; nếu không, yêu cầu bị từ chối để người khác không chiếm được chỗ.
   */
  resume(
    rawCode: string,
    peerId: PeerId,
    token: string,
    socket: PeerSocket,
    now = Date.now(),
  ): JoinResult {
    const code = normalizeRoomCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) return { ok: false, code: 'room-not-found' };

    const peer = room.peers.get(peerId);
    if (!peer || peer.token !== token) return { ok: false, code: 'bad-token' };

    // Đóng socket cũ (nếu còn) để không có hai kết nối cùng một người.
    if (peer.socket !== socket) {
      try {
        peer.socket.close();
      } catch {
        // Socket cũ đã đóng — không có gì phải xử lý.
      }
    }

    peer.socket = socket;
    // Chỗ đã được giữ trong lúc mất kết nối — nay người này online trở lại.
    peer.offlineSince = null;
    room.lastActive = now;
    // Nếu chủ phòng cũ vẫn đang offline thì người vừa quay lại có thể là người
    // duy nhất online. Không trao quyền ở đây thì phòng không còn ai bấm chụp.
    this.promoteHost(room);
    return { ok: true, room, peer, resumed: true };
  }

  get(roomId: string): Room | undefined {
    return this.rooms.get(normalizeRoomCode(roomId));
  }

  /**
   * Ghi nhận một người vừa mất kết nối nhưng **chưa** rời phòng.
   *
   * Chỗ và token được giữ lại cho tới khi hết `RESUME_GRACE_MS`, nên một lần
   * rớt Wi-Fi không làm mất chỗ hay làm lệch thứ tự trong ảnh nhóm.
   */
  markOffline(roomId: string, peerId: PeerId, now = Date.now()): Room | null {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    if (!room) return null;
    const peer = room.peers.get(peerId);
    if (!peer) return null;
    peer.offlineSince = now;
    room.lastActive = now;
    this.promoteHost(room);
    return room;
  }

  /**
   * Chuyển quyền chủ phòng nếu người giữ quyền không còn online.
   *
   * Chỉ chọn trong số người **đang online**: trao quyền cho một người cũng vừa
   * mất kết nối thì phòng vẫn kẹt. Nếu cả phòng đang offline thì để nguyên, ai
   * quay lại trước người đó tiếp tục làm chủ.
   */
  private promoteHost(room: Room): void {
    const current = room.peers.get(room.hostId);
    if (current && current.offlineSince === null) return;

    const next = [...room.peers.values()]
      .filter((peer) => peer.offlineSince === null)
      .sort((a, b) => a.seq - b.seq)[0];
    if (!next) return;

    for (const peer of room.peers.values()) peer.host = false;
    next.host = true;
    room.hostId = next.id;
  }

  /** Xoá hẳn một người khỏi phòng. Trả về phòng nếu phòng vẫn còn người. */
  leave(roomId: string, peerId: PeerId, now = Date.now()): Room | null {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    if (!room) return null;

    room.peers.delete(peerId);
    room.seats.delete(peerId);
    room.lastActive = now;

    if (room.peers.size === 0) {
      this.rooms.delete(room.id);
      return null;
    }

    // Chủ phòng rời đi thì người vào sớm nhất tiếp quản, để phòng không bị kẹt.
    this.promoteHost(room);
    return room;
  }

  /** Ghi nhận chỗ đứng mới cho một người. `null` là trả về vị trí mặc định. */
  setSeat(roomId: string, peerId: PeerId, seat: SeatAdjust | null): Room | null {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    if (!room) return null;
    if (!room.peers.has(peerId)) return null;
    if (seat) room.seats.set(peerId, seat);
    else room.seats.delete(peerId);
    room.lastActive = Date.now();
    return room;
  }

  /** Chỗ đứng của những người còn trong phòng, để gửi kèm `welcome`. */
  seatMap(room: Room): Record<PeerId, SeatAdjust> {
    const out: Record<PeerId, SeatAdjust> = {};
    for (const [peerId, seat] of room.seats) {
      if (room.peers.has(peerId)) out[peerId] = seat;
    }
    return out;
  }

  setPresence(roomId: string, peerId: PeerId, patch: { camera?: boolean; ready?: boolean }): Room | null {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    if (!room) return null;
    const peer = room.peers.get(peerId);
    if (!peer) return null;
    if (patch.camera !== undefined) peer.camera = patch.camera;
    if (patch.ready !== undefined) peer.ready = patch.ready;
    // Mất kết nối thì đồng ý cũng hết hiệu lực. Người dùng phải bấm lại sau khi
    // resume — không âm thầm coi một lần đồng ý cũ là còn giá trị.
    if (patch.ready === false) peer.consent = false;
    room.lastActive = Date.now();
    return room;
  }

  /** Ghi nhận đồng ý chia sẻ khung hình. Chỉ người trong phòng tự bật được. */
  setConsent(roomId: string, peerId: PeerId, value: boolean): Room | null {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    if (!room) return null;
    const peer = room.peers.get(peerId);
    if (!peer || peer.offlineSince !== null) return null;
    peer.consent = value;
    room.lastActive = Date.now();
    return room;
  }

  peers(room: Room): PeerInfo[] {
    // Người đang trong thời gian giữ chỗ không hiện trong danh sách: với những
    // người khác, họ đã rời phòng. Chỗ vẫn được giữ cho tới khi họ quay lại.
    return [...room.peers.values()]
      .filter((peer) => peer.offlineSince === null)
      .sort((a, b) => a.seq - b.seq)
      .map(toPeerInfo);
  }

  broadcast(room: Room, message: ServerMessage, exceptPeerId?: PeerId): void {
    for (const peer of room.peers.values()) {
      if (peer.id === exceptPeerId) continue;
      try {
        peer.socket.send(message);
      } catch {
        // Kết nối hỏng sẽ được dọn ở vòng sweep kế tiếp.
      }
    }
  }

  send(room: Room, peerId: PeerId, message: ServerMessage): void {
    const peer = room.peers.get(peerId);
    if (!peer) return;
    try {
      peer.socket.send(message);
    } catch {
      // Bỏ qua: người nhận đã mất kết nối.
    }
  }

  /** Dọn phòng hết hạn. Trả về id các phòng vừa đóng để thông báo cho người còn lại. */
  sweep(now = Date.now()): string[] {
    const closed: string[] = [];
    for (const [id, room] of this.rooms) {
      // Hết thời gian giữ chỗ thì xoá hẳn người đã mất kết nối.
      for (const peer of [...room.peers.values()]) {
        if (peer.offlineSince === null) continue;
        if (now - peer.offlineSince <= RESUME_GRACE_MS) continue;
        room.peers.delete(peer.id);
        room.seats.delete(peer.id);
      }
      this.promoteHost(room);

      const idle = now - room.lastActive > ROOM_IDLE_MS;
      const expired = now - room.createdAt > ROOM_MAX_AGE_MS;
      if (room.peers.size > 0 && !idle && !expired) continue;
      this.broadcast(room, { type: 'closed', code: 'room-closed' });
      for (const peer of room.peers.values()) {
        try {
          peer.socket.close();
        } catch {
          // Đã đóng.
        }
      }
      this.rooms.delete(id);
      closed.push(id);
    }
    return closed;
  }

  get size(): number {
    return this.rooms.size;
  }

  /** Chỉ dùng cho kiểm thử và thống kê nội bộ. */
  describe(roomId: string): { code: string; peers: number; max: number } | null {
    const room = this.rooms.get(normalizeRoomCode(roomId));
    if (!room) return null;
    return { code: formatRoomCode(room.id), peers: room.peers.size, max: MAX_PEERS };
  }
}
