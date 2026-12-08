import { describe, expect, it } from 'vitest';
import { cutRowFor, framingFromCoverage, measureFraming, HEAD_TO_BODY } from './framing';

/** Vẽ một silhouette đối xứng có bề rộng cho trước theo từng hàng. */
function barMask(width: number, height: number, widthAt: (y: number) => number): Float32Array {
  const alpha = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const span = Math.round(widthAt(y));
    if (span <= 0) continue;
    const start = Math.round((width - span) / 2);
    for (let x = start; x < start + span && x < width; x += 1) alpha[y * width + x] = 1;
  }
  return alpha;
}

/**
 * Một thân người dựng bằng số: đầu tròn, cổ hẹp, vai rộng, thân thẳng.
 * Đây là hình mẫu để kiểm tra phép **đo**, không phải để kiểm tra chất lượng
 * tách nền.
 */
function bodyMask(options: {
  width?: number;
  height?: number;
  headTop: number;
  headHeight: number;
  headWidth: number;
  neckWidth?: number;
  shoulderWidth?: number;
  bodyWidth?: number;
  bottom: number;
  neckHeight?: number;
}): Float32Array {
  const width = options.width ?? 400;
  const height = options.height ?? 600;
  const neck = options.neckWidth ?? Math.round(options.headWidth * 0.35);
  const shoulder = options.shoulderWidth ?? Math.round(options.headWidth * 2.2);
  const body = options.bodyWidth ?? Math.round(options.headWidth * 1.7);
  const headEnd = options.headTop + options.headHeight;
  const neckEnd = headEnd + (options.neckHeight ?? 6);

  return barMask(width, height, (y) => {
    if (y < options.headTop || y > options.bottom) return 0;
    if (y < headEnd) {
      // Đầu: hẹp ở đỉnh, rộng nhất ở giữa, thu lại về phía cổ.
      const t = (y - options.headTop) / options.headHeight;
      const shape = Math.sin(Math.PI * Math.min(1, t * 1.15));
      return Math.max(6, options.headWidth * (0.35 + 0.65 * shape));
    }
    if (y < neckEnd) return neck;
    if (y < neckEnd + 18) {
      const t = (y - neckEnd) / 18;
      return neck + (shoulder - neck) * t;
    }
    return body;
  });
}

describe('measureFraming', () => {
  it('nhận ra người toàn thân khi cả bàn chân nằm trong khung', () => {
    const mask = bodyMask({ headTop: 40, headHeight: 50, headWidth: 40, bottom: 560 });
    const framing = measureFraming(mask, 400, 600);
    expect(framing).not.toBeNull();
    expect(framing?.framing).toBe('full');
    expect(framing?.coverage).toBe(1);
    expect(framing?.bottomClipped).toBe(false);
    expect(framing?.headClipped).toBe(false);
  });

  it('nhận ra khung bán thân khi thân bị cắt ở mép dưới', () => {
    // Khung chỉ cao 150 hàng: đầu 50 hàng, thân chạm mép dưới ở hàng 149.
    // Thân ước lượng 50 · 7,4 = 370 hàng; nhìn thấy 110 hàng ⇒ 0,30.
    const mask = bodyMask({ height: 150, headTop: 40, headHeight: 50, headWidth: 40, bottom: 149 });
    const framing = measureFraming(mask, 400, 150);
    expect(framing?.framing).toBe('bust');
    expect(framing?.bottomClipped).toBe(true);
    expect(framing?.coverage).toBeCloseTo(110 / (50 * HEAD_TO_BODY), 1);
  });

  it('nhận ra khung cận mặt khi chỉ thấy đầu và vai', () => {
    const mask = bodyMask({
      height: 106,
      headTop: 40,
      headHeight: 50,
      headWidth: 40,
      bottom: 105,
      neckHeight: 4,
    });
    const framing = measureFraming(mask, 400, 106);
    expect(framing?.framing).toBe('closeup');
  });

  it('báo đầu bị cắt khi đỉnh đầu chạm mép trên', () => {
    const mask = bodyMask({ headTop: 0, headHeight: 60, headWidth: 44, bottom: 400 });
    const framing = measureFraming(mask, 400, 600);
    expect(framing?.headClipped).toBe(true);
  });

  it('không nhầm vai thành đầu khi người ở xa, silhouette nhỏ', () => {
    // Người toàn thân chỉ cao 120 hàng trong khung 600 — vai rộng hơn đầu.
    const mask = bodyMask({
      headTop: 200,
      headHeight: 16,
      headWidth: 12,
      bottom: 318,
      neckWidth: 5,
      shoulderWidth: 30,
      bodyWidth: 22,
    });
    const framing = measureFraming(mask, 400, 600);
    expect(framing?.framing).toBe('full');
    // Chiều cao đầu phải là đầu thật, không phải khoảng cách tới vai.
    expect(framing?.headHeight).toBeLessThan(26);
  });

  it('vẫn đo được khi không có cổ rõ ràng (tóc phủ vai)', () => {
    const width = 400;
    const height = 600;
    const mask = barMask(width, height, (y) => {
      if (y < 100 || y > 500) return 0;
      // Bề rộng chỉ tăng: không có điểm hẹp nào giữa đầu và vai.
      return 40 + (y - 100) * 0.12;
    });
    const framing = measureFraming(mask, width, height);
    expect(framing).not.toBeNull();
    // Suy từ bề rộng đầu: 1,3 lần bề rộng, và không được vượt quá silhouette.
    expect(framing?.headHeight).toBeGreaterThan(40);
    expect(framing?.headHeight).toBeLessThan(120);
  });

  it('trả null khi không có người', () => {
    expect(measureFraming(new Float32Array(400 * 600), 400, 600)).toBeNull();
  });

  it('bỏ qua đốm nhiễu nhỏ phía trên đầu', () => {
    const mask = bodyMask({ headTop: 100, headHeight: 50, headWidth: 40, bottom: 500 });
    // Ba điểm ảnh lạc ở hàng 10 — không đủ để thành "đỉnh đầu".
    for (const x of [200, 201, 202]) mask[10 * 400 + x] = 1;
    const framing = measureFraming(mask, 400, 600);
    expect(framing?.headTop).toBeGreaterThan(90);
  });
});

describe('cutRowFor', () => {
  it('cắt đúng hàng ứng với mức cơ thể chung', () => {
    const mask = bodyMask({ headTop: 40, headHeight: 50, headWidth: 40, bottom: 560 });
    const framing = measureFraming(mask, 400, 600);
    expect(framing).not.toBeNull();
    if (!framing) return;
    expect(cutRowFor(framing, 0.4)).toBe(
      Math.round(framing.headTop + 0.4 * framing.headHeight * HEAD_TO_BODY),
    );
    expect(cutRowFor(framing, 0.4)).toBeLessThan(framing.bottom);
  });

  it('không cắt quá đáy silhouette', () => {
    const mask = bodyMask({ headTop: 40, headHeight: 50, headWidth: 40, bottom: 200 });
    const framing = measureFraming(mask, 400, 600);
    if (!framing) throw new Error('missing framing');
    expect(cutRowFor(framing, 1)).toBe(framing.bottom + 1);
  });
});

describe('framingFromCoverage', () => {
  it('chia bốn mức theo tỉ lệ cơ thể', () => {
    expect(framingFromCoverage(1)).toBe('full');
    expect(framingFromCoverage(0.86)).toBe('full');
    expect(framingFromCoverage(0.6)).toBe('half');
    expect(framingFromCoverage(0.3)).toBe('bust');
    expect(framingFromCoverage(0.2)).toBe('closeup');
  });
});
