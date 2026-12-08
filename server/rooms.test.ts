import { describe, expect, it } from 'vitest';
import { RoomRegistry } from './rooms';
import type { PeerSocket } from './rooms';
import { formatRoomCode, MAX_PEERS, RESUME_GRACE_MS, ROOM_IDLE_MS, ROOM_MAX_AGE_MS } from '../shared/protocol.ts';
import type { ServerMessage } from '../shared/protocol.ts';

function fakeSocket(): PeerSocket & { messages: ServerMessage[]; closed: boolean } {
  const messages: ServerMessage[] = [];
  return {
    messages,
    closed: false,
    send(message) {
      messages.push(message);
    },
    close() {
      this.closed = true;
    },
  };
}

const T0 = 1_700_000_000_000;

describe('sổ đăng ký phòng', () => {
  it('tạo phòng và đặt người tạo làm chủ', () => {
    const registry = new RoomRegistry();
    const result = registry.create('  An  ', fakeSocket(), T0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.peer.host).toBe(true);
    expect(result.peer.name).toBe('An');
    expect(result.room.id).toHaveLength(8);
    expect(registry.size).toBe(1);
  });

  it('từ chối tên rỗng hoặc chỉ có ký tự điều khiển', () => {
    const registry = new RoomRegistry();
    expect(registry.create('   ', fakeSocket(), T0)).toEqual({
      ok: false,
      code: 'name-required',
    });
    expect(registry.create('\u0000\u0001', fakeSocket(), T0)).toEqual({
      ok: false,
      code: 'name-required',
    });
  });

  it('cắt tên quá dài và bỏ ký tự điều khiển', () => {
    const registry = new RoomRegistry();
    const result = registry.create(`A\u0007B${'x'.repeat(60)}`, fakeSocket(), T0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.peer.name.startsWith('A B')).toBe(true);
    expect(result.peer.name.length).toBeLessThanOrEqual(24);
  });

  it('tham gia phòng đang mở', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const joined = registry.join(created.room.id, 'Bình', fakeSocket(), T0 + 10);
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    expect(joined.peer.host).toBe(false);
    expect(registry.peers(joined.room)).toHaveLength(2);
    expect(registry.peers(joined.room)[1]?.name).toBe('Bình');
  });

  it('chấp nhận mã phòng có gạch nối và chữ thường', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    const messy = `${created.room.id.slice(0, 4).toLowerCase()}-${created.room.id.slice(4).toLowerCase()}`;
    expect(registry.join(messy, 'Bình', fakeSocket(), T0 + 1).ok).toBe(true);
  });

  it('từ chối mã sai và phòng không tồn tại', () => {
    const registry = new RoomRegistry();
    expect(registry.join('abc', 'An', fakeSocket(), T0)).toEqual({
      ok: false,
      code: 'invalid-code',
    });
    expect(registry.join('ABCDEFGH', 'An', fakeSocket(), T0)).toEqual({
      ok: false,
      code: 'room-not-found',
    });
  });

  it('chặn khi phòng đã đủ người', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');

    for (let index = 1; index < MAX_PEERS; index += 1) {
      expect(registry.join(created.room.id, `P${index}`, fakeSocket(), T0 + index).ok).toBe(true);
    }
    expect(registry.join(created.room.id, 'Thừa', fakeSocket(), T0 + 99)).toEqual({
      ok: false,
      code: 'room-full',
    });
  });

  it('giành lại chỗ chỉ khi token khớp', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');

    const wrong = registry.resume(created.room.id, created.peer.id, 'sai-token', fakeSocket(), T0);
    expect(wrong).toEqual({ ok: false, code: 'bad-token' });

    const right = registry.resume(
      created.room.id,
      created.peer.id,
      created.peer.token,
      fakeSocket(),
      T0 + 5,
    );
    expect(right.ok).toBe(true);
    if (!right.ok) return;
    expect(right.resumed).toBe(true);
    expect(right.peer.id).toBe(created.peer.id);
    expect(registry.peers(right.room)).toHaveLength(1);
  });

  it('chuyển vai chủ phòng cho người vào sớm nhất khi chủ rời', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    const second = registry.join(created.room.id, 'Bình', fakeSocket(), T0 + 100);
    const third = registry.join(created.room.id, 'Chi', fakeSocket(), T0 + 200);
    if (!second.ok || !third.ok) throw new Error('join failed');

    const room = registry.leave(created.room.id, created.peer.id, T0 + 300);
    expect(room).not.toBeNull();
    expect(room?.hostId).toBe(second.peer.id);
    expect(room?.peers.get(second.peer.id)?.host).toBe(true);
    expect(room?.peers.get(third.peer.id)?.host).toBe(false);
  });

  it('xoá phòng khi người cuối cùng rời đi', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    expect(registry.leave(created.room.id, created.peer.id, T0 + 1)).toBeNull();
    expect(registry.size).toBe(0);
  });

  it('cập nhật trạng thái camera và sẵn sàng', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    registry.setPresence(created.room.id, created.peer.id, { camera: true, ready: true });
    const [peer] = registry.peers(created.room);
    expect(peer?.camera).toBe(true);
    expect(peer?.ready).toBe(true);
  });

  it('gửi tin nhắn cho mọi người trừ người được chỉ định', () => {
    const registry = new RoomRegistry();
    const hostSocket = fakeSocket();
    const guestSocket = fakeSocket();
    const created = registry.create('An', hostSocket, T0);
    if (!created.ok) throw new Error('create failed');
    const joined = registry.join(created.room.id, 'Bình', guestSocket, T0 + 1);
    if (!joined.ok) throw new Error('join failed');

    registry.broadcast(joined.room, { type: 'peer-left', peerId: 'x' }, created.peer.id);
    expect(hostSocket.messages).toHaveLength(0);
    expect(guestSocket.messages).toHaveLength(1);
  });

  it('đóng phòng không hoạt động và báo cho người còn lại', () => {
    const registry = new RoomRegistry();
    const socket = fakeSocket();
    const created = registry.create('An', socket, T0);
    if (!created.ok) throw new Error('create failed');

    expect(registry.sweep(T0 + ROOM_IDLE_MS - 1000)).toEqual([]);
    const closed = registry.sweep(T0 + ROOM_IDLE_MS + 1000);
    expect(closed).toEqual([created.room.id]);
    expect(socket.messages.at(-1)).toEqual({ type: 'closed', code: 'room-closed' });
    expect(socket.closed).toBe(true);
    expect(registry.size).toBe(0);
  });

  it('đóng phòng quá tuổi kể cả khi vẫn đang hoạt động', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');

    const justBefore = T0 + ROOM_MAX_AGE_MS - 1000;
    registry.setPresence(created.room.id, created.peer.id, { ready: true });
    expect(registry.sweep(justBefore)).toEqual([]);
    expect(registry.sweep(T0 + ROOM_MAX_AGE_MS + 1000)).toEqual([created.room.id]);
  });

  it('mô tả phòng cho trang thống kê', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    const described = registry.describe(created.room.id);
    expect(described).toEqual({
      code: formatRoomCode(created.room.id),
      peers: 1,
      max: MAX_PEERS,
    });
    expect(registry.describe('ABCDEFGH')).toBeNull();
  });

  it('cấp số thứ tự tăng dần, không phụ thuộc thời điểm vào phòng', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    expect(created.peer.seq).toBe(0);

    // Ba người vào cùng một mili giây: `joinedAt` bằng nhau nên không thể dùng
    // làm khoá sắp xếp, nhưng `seq` vẫn phân biệt được và ổn định.
    const second = registry.join(created.room.id, 'Binh', fakeSocket(), T0);
    const third = registry.join(created.room.id, 'Chi', fakeSocket(), T0);
    const fourth = registry.join(created.room.id, 'Dung', fakeSocket(), T0);
    if (!second.ok || !third.ok || !fourth.ok) throw new Error('join failed');

    expect([second.peer.seq, third.peer.seq, fourth.peer.seq]).toEqual([1, 2, 3]);

    const order = registry.peers(created.room).map((peer) => peer.name);
    expect(order).toEqual(['An', 'Binh', 'Chi', 'Dung']);
  });

  it('giữ nguyên số thứ tự khi một người vào lại sau khi mất mạng', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    const guest = registry.join(created.room.id, 'Binh', fakeSocket(), T0);
    if (!guest.ok) throw new Error('join failed');

    const resumed = registry.resume(
      created.room.id,
      guest.peer.id,
      guest.peer.token,
      fakeSocket(),
      T0 + 5000,
    );
    if (!resumed.ok) throw new Error('resume failed');

    expect(resumed.peer.seq).toBe(guest.peer.seq);
    expect(registry.peers(created.room).map((peer) => peer.name)).toEqual(['An', 'Binh']);
  });

  it('người vào sớm nhất kế nhiệm khi chủ phòng rời đi', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    const second = registry.join(created.room.id, 'Binh', fakeSocket(), T0);
    const third = registry.join(created.room.id, 'Chi', fakeSocket(), T0);
    if (!second.ok || !third.ok) throw new Error('join failed');

    const room = registry.leave(created.room.id, created.peer.id, T0 + 10);
    expect(room?.hostId).toBe(second.peer.id);
  });
});

describe('giữ chỗ khi mất kết nối', () => {
  it('giữ chỗ sau khi socket đóng để người đó quay lại được', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    const guest = registry.join(created.room.id, 'Binh', fakeSocket(), T0);
    if (!guest.ok) throw new Error('join failed');

    // Socket đóng: chỗ vẫn được giữ, nhưng người khác không còn thấy họ.
    registry.markOffline(created.room.id, guest.peer.id, T0 + 1000);
    expect(registry.peers(created.room).map((peer) => peer.name)).toEqual(['An']);

    const resumed = registry.resume(
      created.room.id,
      guest.peer.id,
      guest.peer.token,
      fakeSocket(),
      T0 + 4000,
    );
    expect(resumed.ok).toBe(true);
    if (!resumed.ok) return;
    expect(resumed.peer.seq).toBe(guest.peer.seq);
    expect(registry.peers(created.room).map((peer) => peer.name)).toEqual(['An', 'Binh']);
  });

  it('giữ chỗ của người đang chờ quay lại khi tính số người tối đa', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');

    const guests = [];
    for (let index = 1; index < MAX_PEERS; index += 1) {
      const guest = registry.join(created.room.id, `P${index}`, fakeSocket(), T0);
      if (!guest.ok) throw new Error('join failed');
      guests.push(guest);
    }
    const first = guests[0];
    if (!first) throw new Error('missing guest');

    registry.markOffline(created.room.id, first.peer.id, T0 + 1000);
    // Chỗ đang giữ vẫn tính: người thứ sáu không chen được vào.
    expect(registry.join(created.room.id, 'P6', fakeSocket(), T0 + 2000)).toEqual({
      ok: false,
      code: 'room-full',
    });
  });

  it('thu hồi chỗ khi hết thời gian giữ', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    const guest = registry.join(created.room.id, 'Binh', fakeSocket(), T0);
    if (!guest.ok) throw new Error('join failed');

    registry.markOffline(created.room.id, guest.peer.id, T0 + 1000);
    registry.sweep(T0 + 1000 + RESUME_GRACE_MS + 1);

    expect(registry.peers(created.room).map((peer) => peer.name)).toEqual(['An']);
    expect(created.room.seats.size).toBe(0);
    // Chỗ đã thu hồi thì token cũ không còn giá trị.
    expect(registry.resume(created.room.id, guest.peer.id, guest.peer.token, fakeSocket(), T0 + 60_000)).toEqual({
      ok: false,
      code: 'bad-token',
    });
  });

  it('trao quyền chủ phòng cho người còn online, không trao cho người vừa mất kết nối', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    const second = registry.join(created.room.id, 'Binh', fakeSocket(), T0);
    const third = registry.join(created.room.id, 'Chi', fakeSocket(), T0);
    if (!second.ok || !third.ok) throw new Error('join failed');

    registry.markOffline(created.room.id, created.peer.id, T0 + 100);
    expect(created.room.hostId).toBe(second.peer.id);

    // Người thứ ba cũng mất kết nối: quyền phải ở lại với người duy nhất còn online.
    registry.markOffline(created.room.id, third.peer.id, T0 + 200);
    expect(created.room.hostId).toBe(second.peer.id);
  });
});

describe('chỗ đứng trong ảnh studio', () => {
  it('lưu và trả lại chỗ đứng của từng người', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    const guest = registry.join(created.room.id, 'Binh', fakeSocket(), T0);
    if (!guest.ok) throw new Error('join failed');

    registry.setSeat(created.room.id, guest.peer.id, { x: 0.2, scale: 1.1 });
    expect(registry.seatMap(created.room)).toEqual({ [guest.peer.id]: { x: 0.2, scale: 1.1 } });

    registry.setSeat(created.room.id, guest.peer.id, null);
    expect(registry.seatMap(created.room)).toEqual({});
  });

  it('bỏ chỗ đứng của người đã rời phòng', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    const guest = registry.join(created.room.id, 'Binh', fakeSocket(), T0);
    if (!guest.ok) throw new Error('join failed');

    registry.setSeat(created.room.id, guest.peer.id, { x: 0.2, scale: 1 });
    registry.leave(created.room.id, guest.peer.id, T0 + 10);
    expect(created.room.seats.size).toBe(0);
  });

  it('không ghi chỗ đứng cho người không ở trong phòng', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    expect(registry.setSeat(created.room.id, 'khong-ton-tai', { x: 0.2, scale: 1 })).toBeNull();
    expect(created.room.seats.size).toBe(0);
  });
});

describe('kế nhiệm chủ phòng sau khi cả phòng mất kết nối', () => {
  it('trao quyền cho người quay lại khi chủ phòng vẫn đang offline', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    const guest = registry.join(created.room.id, 'Binh', fakeSocket(), T0);
    if (!guest.ok) throw new Error('join failed');

    // Chủ phòng mất kết nối trước, rồi tới người còn lại: phòng không còn ai
    // online nên chưa trao quyền cho ai.
    registry.markOffline(created.room.id, created.peer.id, T0 + 100);
    registry.markOffline(created.room.id, guest.peer.id, T0 + 200);
    expect(created.room.hostId).toBe(guest.peer.id);

    // Chỉ người khách quay lại. Nếu không trao quyền ở đây, phòng có người
    // nhưng không ai bấm được nút chụp.
    const resumed = registry.resume(created.room.id, guest.peer.id, guest.peer.token, fakeSocket(), T0 + 500);
    expect(resumed.ok).toBe(true);
    expect(created.room.hostId).toBe(guest.peer.id);
    expect(registry.peers(created.room)[0]?.host).toBe(true);
  });

  it('giữ nguyên chủ phòng khi chính họ quay lại', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    const guest = registry.join(created.room.id, 'Binh', fakeSocket(), T0);
    if (!guest.ok) throw new Error('join failed');

    registry.markOffline(created.room.id, created.peer.id, T0 + 100);
    // Người khách lên làm chủ trong lúc chờ.
    expect(created.room.hostId).toBe(guest.peer.id);

    registry.resume(created.room.id, created.peer.id, created.peer.token, fakeSocket(), T0 + 500);
    // Chủ cũ quay lại thì vào vai khách, không có hai chủ phòng.
    expect(created.room.hostId).toBe(guest.peer.id);
    expect(registry.peers(created.room).filter((peer) => peer.host)).toHaveLength(1);
  });

  it('đồng ý là riêng từng người và mất hiệu lực khi rút trạng thái sẵn sàng', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    const guest = registry.join(created.room.id, 'Binh', fakeSocket(), T0);
    if (!guest.ok) throw new Error('join failed');

    expect(registry.peers(created.room).every((peer) => !peer.consent)).toBe(true);
    registry.setConsent(created.room.id, created.peer.id, true);
    expect(registry.peers(created.room).map((peer) => peer.consent)).toEqual([true, false]);

    registry.setPresence(created.room.id, created.peer.id, { ready: false });
    expect(registry.peers(created.room).every((peer) => !peer.consent)).toBe(true);
  });

  it('người mất kết nối không tự bật lại được quyền chia sẻ ảnh', () => {
    const registry = new RoomRegistry();
    const created = registry.create('An', fakeSocket(), T0);
    if (!created.ok) throw new Error('create failed');
    registry.markOffline(created.room.id, created.peer.id, T0 + 100);
    expect(registry.setConsent(created.room.id, created.peer.id, true)).toBeNull();
  });
});
