import { describe, expect, it } from 'vitest';
import { planArrangement } from './arrange';
import type { ArrangableSubject } from './arrange';
import { cutRowFor } from './framing';
import type { Framing } from './framing';

const WIDTH = 2400;
const HEIGHT = 1500;

function fakeFraming(overrides: Partial<Framing> = {}): Framing {
  const profile = new Float32Array(1200).fill(120);
  return {
    headTop: 40,
    chinY: 90,
    headHeight: 50,
    headWidth: 40,
    shoulderY: 100,
    bottom: 1199,
    visibleHeight: 1160,
    bodyHeight: 370,
    coverage: 0.3,
    framing: 'bust',
    headClipped: false,
    bottomClipped: true,
    profile,
    ...overrides,
  };
}

function subject(id: string, overrides: Partial<ArrangableSubject> = {}): ArrangableSubject {
  return {
    id,
    framing: fakeFraming(),
    sourceHeadPx: 400,
    x: null,
    scale: 1,
    ...overrides,
  };
}

describe('planArrangement', () => {
  it('chuẩn hoá theo chiều cao đầu: hai người cùng khung thì cùng hệ số phóng', () => {
    const plan = planArrangement([subject('a'), subject('b')], WIDTH, HEIGHT);
    const [a, b] = plan.placements;
    expect(a?.scale).toBeCloseTo(b?.scale as number, 6);
    expect(a?.headTop).toBe(b?.headTop);
    expect(plan.coverage).toBeCloseTo(0.3, 5);
    expect(plan.framing).toBe('bust');
  });

  it('người cận mặt không bị phóng to hơn người cùng khung', () => {
    // Đầu 50 px ở cả hai: người thứ hai chỉ là silhouette thấp hơn (cùng khung
    // nhưng ở xa hơn), nên hệ số phóng phải bằng nhau, không phụ thuộc chiều
    // cao silhouette.
    const short = subject('short', { framing: fakeFraming({ bottom: 400, visibleHeight: 360 }) });
    const tall = subject('tall');
    const plan = planArrangement([short, tall], WIDTH, HEIGHT);
    expect(plan.placements[0]?.scale).toBeCloseTo(plan.placements[1]?.scale as number, 6);
  });

  it('nhóm trộn khung thì lấy khung chặt nhất và cắt bớt người toàn thân', () => {
    const full = subject('full', {
      framing: fakeFraming({ coverage: 1, framing: 'full', bottom: 1199, bottomClipped: false }),
    });
    const bust = subject('bust');
    const plan = planArrangement([full, bust], WIDTH, HEIGHT);
    expect(plan.coverage).toBeCloseTo(0.3, 5);
    const fullCut = cutRowFor(full.framing, plan.coverage);
    expect(plan.placements[0]?.sourceHeight).toBe(fullCut);
    // Cắt bớt chứ không kéo dài: không bao giờ vẽ quá đáy silhouette có thật.
    expect(plan.placements[0]?.sourceHeight).toBeLessThan(full.framing.bottom);
    expect(plan.placements[1]?.sourceHeight).toBeLessThanOrEqual(bust.framing.bottom + 1);
  });

  it('khung cận mặt thì không vẽ đường sàn', () => {
    const plan = planArrangement([subject('a', { framing: fakeFraming({ coverage: 0.2 }) })], WIDTH, HEIGHT);
    expect(plan.floor).toBe(false);
    const full = planArrangement([subject('b', { framing: fakeFraming({ coverage: 1 }) })], WIDTH, HEIGHT);
    expect(full.floor).toBe(true);
  });

  it('báo chặn khi đỉnh đầu nằm ngoài khung', () => {
    const plan = planArrangement(
      [subject('a'), subject('b', { framing: fakeFraming({ headClipped: true }) })],
      WIDTH,
      HEIGHT,
    );
    expect(plan.blockers).toEqual([{ id: 'b', reason: 'headCut' }]);
  });

  it('báo chặn khi người ở quá xa camera', () => {
    const plan = planArrangement([subject('a', { sourceHeadPx: 20 })], WIDTH, HEIGHT);
    expect(plan.blockers.map((entry) => entry.reason)).toContain('tooFar');
  });

  it('báo chặn khi phải phóng đầu quá nhiều so với ảnh nguồn', () => {
    const plan = planArrangement([subject('a', { sourceHeadPx: 60 })], WIDTH, HEIGHT);
    expect(plan.blockers.map((entry) => entry.reason)).toContain('lowResolution');
  });

  it('năm người vẫn nằm trong khung', () => {
    const people = ['a', 'b', 'c', 'd', 'e'].map((id) => subject(id));
    const plan = planArrangement(people, WIDTH, HEIGHT);
    expect(plan.placements).toHaveLength(5);
    for (const placement of plan.placements) {
      expect(placement.x).toBeGreaterThan(0);
      expect(placement.x).toBeLessThan(WIDTH);
    }
    const first = plan.placements[0] as { x: number };
    const last = plan.placements[4] as { x: number };
    expect(last.x - first.x).toBeLessThan(WIDTH * 0.94 + 1);
  });

  it('tôn trọng vị trí người dùng đã kéo', () => {
    const plan = planArrangement([subject('a'), subject('b', { x: 0.2 })], WIDTH, HEIGHT);
    expect(plan.placements[1]?.x).toBeCloseTo(WIDTH * 0.2, 3);
  });

  it('nhân hệ số cỡ người dùng chọn', () => {
    const base = planArrangement([subject('a')], WIDTH, HEIGHT);
    const bigger = planArrangement([subject('a', { scale: 1.2 })], WIDTH, HEIGHT);
    expect(bigger.placements[0]?.scale).toBeCloseTo((base.placements[0]?.scale as number) * 1.2, 4);
  });

  it('rỗng thì trả kế hoạch rỗng, không ném lỗi', () => {
    const plan = planArrangement([], WIDTH, HEIGHT);
    expect(plan.placements).toEqual([]);
    expect(plan.blockers).toEqual([]);
    expect(plan.cropTop).toBe(0);
  });

  it('cắt bớt nền trống phía trên nhưng không bao giờ cắt vào tóc', () => {
    // Khung 1500 hàng, nhóm chỉ phủ 0,3 cơ thể ⇒ vùng nhìn thấy thấp hơn khung
    // nhiều, nên phía trên đỉnh đầu là một dải nền trống.
    const plan = planArrangement([subject('a'), subject('b')], WIDTH, HEIGHT);
    expect(plan.cropTop).toBeGreaterThan(0);
    // Còn chừa khoảng thở trên đỉnh đầu.
    expect(plan.cropTop).toBeLessThan(plan.placements[0]?.headTop as number);
    // Đáy vùng nhìn thấy vẫn nằm trong ảnh còn lại sau khi cắt.
    expect(plan.baseline - plan.cropTop).toBeGreaterThan(HEIGHT * 0.5);
  });

  it('nhóm toàn thân: cắt xong thì đầu gần mép trên, chân gần mép dưới', () => {
    const full = subject('a', {
      framing: fakeFraming({ coverage: 1, framing: 'full', bottomClipped: false, bodyHeight: 1160 }),
    });
    const plan = planArrangement([full], WIDTH, HEIGHT);
    expect(plan.floor).toBe(true);
    // Cả khung toàn thân cũng còn lề trên (vùng nhìn thấy chỉ chiếm TARGET_FILL),
    // nên cắt đi là đúng — miễn sau khi cắt đầu không chạm mép.
    const outputHeight = HEIGHT - plan.cropTop;
    const headGap = (plan.placements[0]?.headTop as number) - plan.cropTop;
    expect(headGap).toBeGreaterThan(0);
    expect(headGap).toBeLessThan(outputHeight * 0.1);
    expect(plan.baseline - plan.cropTop).toBeGreaterThan(outputHeight * 0.9);
  });
});
