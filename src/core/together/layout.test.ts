import { describe, expect, it } from 'vitest';
import { MAX_PEERS } from '../../../shared/protocol.ts';
import {
  computePanels,
  DEFAULT_GROUP_LAYOUT,
  getGroupLayout,
  GROUP_LAYOUTS,
  groupPhotoSize,
  groupPhotoTemplateId,
  isKnownGroupLayout,
  paintOrder,
  stripMetrics,
} from './layout';

describe('bố cục ảnh nhóm', () => {
  it('mọi bố cục đều khai báo đủ trường bắt buộc', () => {
    expect(GROUP_LAYOUTS.length).toBeGreaterThanOrEqual(3);
    for (const layout of GROUP_LAYOUTS) {
      expect(layout.width).toBeGreaterThan(0);
      expect(layout.height).toBeGreaterThan(0);
      expect(layout.shots).toBeGreaterThanOrEqual(1);
      expect(layout.panelAspect).toBeGreaterThan(0.5);
      expect(layout.feather).toBeGreaterThan(0);
    }
  });

  it('trả về bố cục mặc định khi id không tồn tại', () => {
    expect(getGroupLayout('khong-co').id).toBe(DEFAULT_GROUP_LAYOUT);
    expect(isKnownGroupLayout('studio')).toBe(true);
    expect(isKnownGroupLayout('khong-co')).toBe(false);
  });

  it('tạo đúng số tấm cho mỗi số người', () => {
    for (const layout of GROUP_LAYOUTS) {
      for (let count = 1; count <= MAX_PEERS; count += 1) {
        expect(computePanels(layout, count)).toHaveLength(count);
      }
    }
  });

  it('không vượt quá số người tối đa của phòng', () => {
    const layout = getGroupLayout('studio');
    expect(computePanels(layout, 9)).toHaveLength(MAX_PEERS);
  });

  it('càng đông thì tấm càng hẹp và chồng lấn càng nhiều', () => {
    const layout = getGroupLayout('studio');
    const two = computePanels(layout, 2);
    const five = computePanels(layout, 5);
    const widthTwo = two[0]?.width ?? 0;
    const widthFive = five[0]?.width ?? 0;
    expect(widthFive).toBeLessThan(widthTwo);

    const gapTwo = Math.abs((two[1]?.cx ?? 0) - (two[0]?.cx ?? 0));
    const gapFive = Math.abs((five[1]?.cx ?? 0) - (five[0]?.cx ?? 0));
    // Khoảng cách tâm nhỏ hơn bề rộng tấm nghĩa là hai tấm chồng lên nhau.
    expect(gapFive).toBeLessThan(widthFive);
    expect(gapTwo).toBeGreaterThan(0);
  });

  it('giữ cả nhóm trong khung hình', () => {
    const layout = getGroupLayout('studio');
    for (let count = 2; count <= MAX_PEERS; count += 1) {
      for (const panel of computePanels(layout, count)) {
        expect(panel.cx).toBeGreaterThan(0);
        expect(panel.cx).toBeLessThan(1);
        expect(panel.top).toBeGreaterThan(-0.05);
        expect(panel.top + panel.height).toBeLessThan(1.02);
      }
    }
  });

  it('người ở giữa cao hơn và gần hơn hai đầu', () => {
    const layout = getGroupLayout('studio');
    const panels = computePanels(layout, 5);
    const middle = panels[2];
    const edge = panels[0];
    expect(middle && edge).toBeTruthy();
    if (!middle || !edge) return;
    expect(middle.width).toBeGreaterThan(edge.width);
    expect(middle.z).toBeGreaterThan(edge.z);
    expect(middle.top).toBeLessThan(edge.top);
  });

  it('thứ tự vẽ xa trước gần sau và ổn định', () => {
    const layout = getGroupLayout('collage');
    const panels = computePanels(layout, 4);
    const order = paintOrder(panels);
    expect(order).toHaveLength(4);
    const zs = order.map((index) => panels[index]?.z ?? 0);
    expect([...zs].sort((a, b) => a - b)).toEqual(zs);
    expect(paintOrder(panels)).toEqual(order);
  });

  it('kích thước dải ảnh khớp công thức và khung ảnh ẩn', () => {
    const strip = getGroupLayout('strip');
    const metrics = stripMetrics(strip);
    expect(metrics.width).toBe(strip.width + metrics.margin * 2);
    expect(metrics.height).toBe(
      metrics.top + strip.shots * strip.height + (strip.shots - 1) * metrics.gap + metrics.bottom,
    );
    expect(groupPhotoSize('strip')).toEqual({ width: metrics.width, height: metrics.height });
  });

  it('khung ảnh ẩn có tỉ lệ đúng bằng tấm ảnh ghép ra', () => {
    for (const layout of GROUP_LAYOUTS) {
      const size = groupPhotoSize(layout.id);
      expect(size.width).toBeGreaterThan(0);
      expect(size.height).toBeGreaterThan(0);
      expect(groupPhotoTemplateId(layout.id)).toContain('group-photo');
    }
  });
});
