import { describe, expect, it } from 'vitest';
import { sanitizeSeat, SEAT_MAX_SCALE, SEAT_MIN_SCALE } from '../../../shared/protocol.ts';
import type { SeatAdjust } from '../../../shared/protocol.ts';
import { defaultSeats, edgeContact, paintOrderForSeats, resolveSeats, seatPositions } from './studio';

describe('chuẩn hoá chỗ đứng nhận từ mạng', () => {
  it('kẹp toạ độ và hệ số phóng vào khoảng hợp lệ', () => {
    expect(sanitizeSeat({ x: -3, scale: 99 })).toEqual({ x: 0, scale: SEAT_MAX_SCALE });
    expect(sanitizeSeat({ x: 4, scale: 0 })).toEqual({ x: 1, scale: SEAT_MIN_SCALE });
    expect(sanitizeSeat({ x: 0.25, scale: 1.2 })).toEqual({ x: 0.25, scale: 1.2 });
  });

  it('từ chối giá trị không dùng được để vẽ', () => {
    // `NaN` và vô cực sẽ làm phép vẽ của mọi máy trong phòng sinh ra ảnh trắng.
    expect(sanitizeSeat({ x: Number.NaN, scale: 1 })).toBeNull();
    expect(sanitizeSeat({ x: 0.5, scale: Number.POSITIVE_INFINITY })).toBeNull();
    expect(sanitizeSeat({ x: '0.5', scale: 1 })).toBeNull();
    expect(sanitizeSeat(null)).toBeNull();
    expect(sanitizeSeat(undefined)).toBeNull();
    expect(sanitizeSeat(42)).toBeNull();
  });
});

describe('bố cục chỗ đứng mặc định', () => {
  it('dàn đều và đối xứng quanh giữa khung', () => {
    const positions = seatPositions(4);
    expect(positions).toHaveLength(4);
    for (let index = 0; index < positions.length; index += 1) {
      const mirror = positions[positions.length - 1 - index] as number;
      expect(positions[index] as number).toBeCloseTo(1 - mirror, 10);
    }
  });

  it('mặc định không ai bị phóng hay thu nhỏ: cỡ do khung hình quyết định', () => {
    // Bản cũ cho người ở hai đầu nhỏ hơn để "tạo chiều sâu ống kính". Đó là
    // bịa ra một phép biến đổi hình thể không có trong ảnh gốc, và nó xung đột
    // với phép chuẩn hoá theo chiều cao đầu. Giờ mọi người bắt đầu ở 1,0 và bộ
    // xếp tự tính cỡ từ đầu của chính họ.
    const seats = defaultSeats(['a', 'b', 'c', 'd', 'e']);
    for (const seat of seats) {
      expect(seat.scale).toBe(1);
      expect(seat.auto).toBe(true);
    }
  });

  it('giữ đúng thứ tự id được truyền vào', () => {
    const seats = defaultSeats(['c', 'a', 'b']);
    expect(seats.map((seat) => seat.id)).toEqual(['c', 'a', 'b']);
    // Thứ tự quyết định vị trí, không phải tên: người đầu tiên luôn ở bên trái.
    expect(seats[0]?.x).toBeLessThan(seats[1]?.x as number);
    expect(seats[1]?.x).toBeLessThan(seats[2]?.x as number);
  });
});

describe('gộp điều chỉnh tay vào bố cục', () => {
  const ids = ['a', 'b', 'c'];

  it('chỉ đổi đúng người được chỉnh', () => {
    const base = defaultSeats(ids);
    const overrides = new Map<string, SeatAdjust>([['b', { x: 0.1, scale: 1.3 }]]);
    const seats = resolveSeats(ids, overrides);

    expect(seats[0]).toEqual(base[0]);
    expect(seats[1]).toEqual({ id: 'b', x: 0.1, scale: 1.3, auto: false });
    expect(seats[2]).toEqual(base[2]);
  });

  it('bỏ qua điều chỉnh của người không còn trong danh sách', () => {
    // Điều chỉnh còn sót lại của người đã rời phòng không được tạo ra chỗ thứ tư.
    const overrides = new Map<string, SeatAdjust>([
      ['a', { x: 0.2, scale: 1 }],
      ['nguoi-da-roi', { x: 0.9, scale: 1.3 }],
    ]);
    const seats = resolveSeats(ids, overrides);
    expect(seats.map((seat) => seat.id)).toEqual(ids);
  });

  it('hai máy cùng đầu vào cho ra cùng bố cục, bất kể thứ tự chỉnh', () => {
    // Đây là điều kiện để ảnh ghép trên hai máy giống nhau: bố cục là hàm thuần
    // của (danh sách id, bảng điều chỉnh), không phụ thuộc lịch sử thao tác.
    const overrides = new Map<string, SeatAdjust>([
      ['a', { x: 0.15, scale: 0.9 }],
      ['c', { x: 0.85, scale: 1.2 }],
    ]);
    expect(resolveSeats(ids, overrides)).toEqual(resolveSeats(ids, overrides));
  });
});

describe('thứ tự vẽ khi người chồng lấn', () => {
  it('người nhỏ hơn đứng sau, người lớn hơn đứng trước', () => {
    const people = [
      { id: 'giữa', x: 0.5, scale: 1 },
      { id: 'trái', x: 0.2, scale: 0.94 },
      { id: 'phải', x: 0.8, scale: 0.94 },
    ];
    const ordered = paintOrderForSeats(people).map((person) => person.id);
    expect(ordered).toEqual(['trái', 'phải', 'giữa']);
  });

  it('ổn định khi cùng cỡ và cùng vị trí', () => {
    const people = [
      { id: 'a', x: 0.5, scale: 1 },
      { id: 'b', x: 0.5, scale: 1 },
      { id: 'c', x: 0.5, scale: 1 },
    ];
    expect(paintOrderForSeats(people).map((person) => person.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('người bị cắt khỏi khung', () => {
  const width = 700;
  const height = 525;

  it('báo đúng mép bị chạm', () => {
    expect(edgeContact({ left: 120, top: 40, right: 480, bottom: 525 }, width, height)).toEqual({
      top: false,
      bottom: true,
      left: false,
      right: false,
    });
    expect(edgeContact({ left: 0, top: 0, right: 699, bottom: 400 }, width, height)).toEqual({
      top: true,
      bottom: false,
      left: true,
      right: true,
    });
  });

  it('người nằm trọn trong khung thì không báo gì', () => {
    expect(edgeContact({ left: 90, top: 30, right: 610, bottom: 500 }, width, height)).toEqual({
      top: false,
      bottom: false,
      left: false,
      right: false,
    });
  });

  it('mép cách một điểm ảnh vẫn tính là chạm, vì đó là răng cưa của mặt nạ', () => {
    expect(edgeContact({ left: 1, top: 1, right: 699, bottom: 524 }, width, height)).toEqual({
      top: true,
      bottom: true,
      left: true,
      right: true,
    });
  });
});
