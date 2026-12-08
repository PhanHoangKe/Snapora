import { describe, expect, it, vi } from 'vitest';
import {
  CHUNK_SIZE,
  chunkCount,
  crc32,
  decodeChunk,
  encodeChunk,
  FrameReceiver,
  MAX_FRAME_BYTES,
} from './transfer';
import type { FrameMeta } from './transfer';

function meta(overrides: Partial<FrameMeta> = {}): FrameMeta {
  return {
    transferId: 1,
    shot: 0,
    width: 640,
    height: 480,
    bytes: CHUNK_SIZE * 2 + 10,
    mime: 'image/jpeg',
    crc: 0,
    ...overrides,
  };
}

function chunksFor(bytes: Uint8Array, transferId = 1): ArrayBuffer[] {
  const total = chunkCount(bytes.byteLength);
  const out: ArrayBuffer[] = [];
  for (let index = 0; index < total; index += 1) {
    const start = index * CHUNK_SIZE;
    out.push(
      encodeChunk(transferId, index, total, bytes.subarray(start, start + CHUNK_SIZE)),
    );
  }
  return out;
}

describe('mảnh truyền ảnh', () => {
  it('mã hoá rồi giải mã trả lại đúng dữ liệu', () => {
    const payload = new Uint8Array([1, 2, 3, 250, 0, 42]);
    const decoded = decodeChunk(encodeChunk(7, 2, 9, payload));
    expect(decoded).not.toBeNull();
    expect(decoded?.transferId).toBe(7);
    expect(decoded?.index).toBe(2);
    expect(decoded?.total).toBe(9);
    expect(Array.from(decoded?.payload ?? [])).toEqual([1, 2, 3, 250, 0, 42]);
  });

  it('từ chối dữ liệu không đúng định dạng', () => {
    expect(decodeChunk(new ArrayBuffer(4))).toBeNull();
    const wrong = encodeChunk(1, 0, 1, new Uint8Array([9]));
    new DataView(wrong).setUint8(0, 0);
    expect(decodeChunk(wrong)).toBeNull();
  });

  it('tính đúng số mảnh cần gửi', () => {
    expect(chunkCount(1)).toBe(1);
    expect(chunkCount(CHUNK_SIZE)).toBe(1);
    expect(chunkCount(CHUNK_SIZE + 1)).toBe(2);
  });
});

describe('CRC32', () => {
  it('khớp giá trị chuẩn của CRC-32/ISO-HDLC', () => {
    // Vector kiểm thử chuẩn: "123456789" → 0xCBF43926
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
  });

  it('phát hiện lệch một bit', () => {
    const source = new Uint8Array(64).fill(7);
    const tampered = new Uint8Array(source);
    tampered[31] = 8;
    expect(crc32(source)).not.toBe(crc32(tampered));
  });
});

describe('FrameReceiver', () => {
  it('lắp ghép lại đúng nội dung từ nhiều mảnh', async () => {
    const source = new Uint8Array(CHUNK_SIZE * 2 + 10);
    for (let i = 0; i < source.length; i += 1) source[i] = i % 251;

    const receiver = new FrameReceiver();
    expect(receiver.expect(meta({ bytes: source.length, crc: crc32(source) }))).toBe(true);

    let result: { blob: Blob } | null = null;
    for (const buffer of chunksFor(source)) {
      const decoded = decodeChunk(buffer);
      expect(decoded).not.toBeNull();
      if (decoded) result = receiver.push(decoded) ?? result;
    }

    expect(result).not.toBeNull();
    // jsdom không có Blob.arrayBuffer(); kích thước và kiểu là đủ để khẳng định
    // ảnh đã được lắp đầy đủ — nội dung từng byte đã được kiểm ở trên.
    const blob = (result as { blob: Blob }).blob;
    expect(blob.size).toBe(source.length);
    expect(blob.type).toBe('image/jpeg');
    expect(receiver.pending).toBe(0);
  });

  it('giữ nguyên chủ nhân khung khi máy khác chuyển tiếp', () => {
    const source = new Uint8Array(2048).fill(3);
    const receiver = new FrameReceiver();
    receiver.expect(meta({ bytes: source.length, crc: crc32(source), ownerId: 'nguoi-goc' }));
    let result: { meta: FrameMeta } | null = null;
    for (const buffer of chunksFor(source)) {
      const decoded = decodeChunk(buffer);
      if (decoded) result = receiver.push(decoded) ?? result;
    }
    expect(result?.meta.ownerId).toBe('nguoi-goc');
  });

  it('ghép đúng thứ tự kể cả khi mảnh tới lệch thứ tự', () => {
    const source = new Uint8Array(CHUNK_SIZE * 2 + 10);
    for (let i = 0; i < source.length; i += 1) source[i] = i % 97;
    const buffers = chunksFor(source).reverse();

    const receiver = new FrameReceiver();
    receiver.expect(meta({ bytes: source.length, crc: crc32(source) }));
    let result: { blob: Blob } | null = null;
    for (const buffer of buffers) {
      const decoded = decodeChunk(buffer);
      if (decoded) result = receiver.push(decoded) ?? result;
    }
    expect(result).not.toBeNull();
  });

  it('từ chối khung có CRC sai và báo cho bên gọi biết', () => {
    const source = new Uint8Array(CHUNK_SIZE * 2 + 10).fill(3);
    const onCorrupt = vi.fn();
    const receiver = new FrameReceiver(3, onCorrupt);

    // Khai báo sai CRC: mọi mảnh đều tới nhưng dữ liệu không được tin.
    receiver.expect(meta({ bytes: source.length, crc: crc32(source) + 1 }));

    let result: { blob: Blob } | null = null;
    for (const buffer of chunksFor(source)) {
      const decoded = decodeChunk(buffer);
      if (decoded) result = receiver.push(decoded) ?? result;
    }

    expect(result).toBeNull();
    expect(onCorrupt).toHaveBeenCalledTimes(1);
    expect(receiver.pending).toBe(0);
  });

  it('mảnh trùng không được đếm hai lần', () => {
    const source = new Uint8Array(CHUNK_SIZE + 4).fill(9);
    const buffers = chunksFor(source).map((buffer) => decodeChunk(buffer));
    const receiver = new FrameReceiver();
    receiver.expect(meta({ bytes: source.length, crc: crc32(source) }));

    const first = buffers[0];
    expect(first).not.toBeNull();
    if (!first) return;

    // Cùng một mảnh tới ba lần: nếu đếm theo số lần đẩy, khung sẽ "hoàn tất"
    // khi vẫn còn thiếu mảnh cuối và ghép ra ảnh cụt.
    expect(receiver.push(first)).toBeNull();
    expect(receiver.push(first)).toBeNull();
    expect(receiver.push(first)).toBeNull();

    const second = buffers[1];
    expect(second).not.toBeNull();
    expect(second && receiver.push(second)).not.toBeNull();
  });

  it('bỏ qua mảnh của lượt chuyển không được khai báo', () => {
    const receiver = new FrameReceiver();
    const decoded = decodeChunk(encodeChunk(99, 0, 1, new Uint8Array([1, 2])));
    expect(decoded).not.toBeNull();
    expect(decoded && receiver.push(decoded)).toBeNull();
  });

  it('từ chối metadata vượt giới hạn bộ nhớ', () => {
    const receiver = new FrameReceiver();
    expect(receiver.expect(meta({ bytes: MAX_FRAME_BYTES + 1 }))).toBe(false);
    expect(receiver.expect(meta({ bytes: 0 }))).toBe(false);
    expect(receiver.pending).toBe(0);
  });

  it('bỏ mảnh có chỉ số nằm ngoài phạm vi', () => {
    const receiver = new FrameReceiver();
    receiver.expect(meta({ bytes: 32 }));
    expect(receiver.push({ transferId: 1, index: 3, total: 2, payload: new Uint8Array(4) })).toBeNull();
    expect(receiver.push({ transferId: 1, index: 0, total: 2, payload: new Uint8Array(200) })).toBeNull();
  });

  it('giới hạn số lượt chuyển đang dở để không phình bộ nhớ', () => {
    const receiver = new FrameReceiver(2);
    receiver.expect(meta({ transferId: 1 }));
    receiver.expect(meta({ transferId: 2 }));
    receiver.expect(meta({ transferId: 3 }));
    expect(receiver.pending).toBe(2);
  });
});
