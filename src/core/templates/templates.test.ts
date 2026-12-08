import { describe, expect, it } from 'vitest';
import { TEMPLATES, getTemplate } from './index';
import { countSlots, getSlotLayers, templateAspect } from './types';

describe('template library', () => {
  it('có id duy nhất cho mọi template', () => {
    const ids = new Set(TEMPLATES.map((t) => t.id));
    expect(ids.size).toBe(TEMPLATES.length);
  });

  it('mọi template đều có kích thước dương', () => {
    for (const template of TEMPLATES) {
      expect(template.width).toBeGreaterThan(0);
      expect(template.height).toBeGreaterThan(0);
    }
  });

  it('chỉ số khung liên tục từ 0 và khớp với số khung', () => {
    for (const template of TEMPLATES) {
      const slots = getSlotLayers(template);
      const indexes = slots.map((slot) => slot.index).sort((a, b) => a - b);
      expect(indexes).toEqual(Array.from({ length: slots.length }, (_, i) => i));
      expect(countSlots(template)).toBe(slots.length);
      expect(slots.length).toBeGreaterThan(0);
    }
  });

  it('khung ảnh không vượt ra ngoài canvas', () => {
    for (const template of TEMPLATES) {
      for (const slot of getSlotLayers(template)) {
        expect(slot.x).toBeGreaterThanOrEqual(0);
        expect(slot.y).toBeGreaterThanOrEqual(0);
        expect(slot.x + slot.w).toBeLessThanOrEqual(template.width + 0.01);
        expect(slot.y + slot.h).toBeLessThanOrEqual(template.height + 0.01);
        expect(slot.w).toBeGreaterThan(0);
        expect(slot.h).toBeGreaterThan(0);
      }
    }
  });

  it('khung ảnh không chồng lên nhau', () => {
    for (const template of TEMPLATES) {
      const slots = getSlotLayers(template);
      for (let i = 0; i < slots.length; i += 1) {
        for (let j = i + 1; j < slots.length; j += 1) {
          const a = slots[i];
          const b = slots[j];
          if (!a || !b) continue;
          const overlapX = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
          const overlapY = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
          expect(overlapX * overlapY).toBe(0);
        }
      }
    }
  });

  it('chữ trong template có cỡ dương và nằm trong canvas', () => {
    for (const template of TEMPLATES) {
      for (const layer of template.layers) {
        if (layer.kind !== 'text') continue;
        expect(layer.size).toBeGreaterThan(0);
        expect(layer.x).toBeGreaterThanOrEqual(0);
        expect(layer.y).toBeGreaterThanOrEqual(0);
        expect(layer.y + layer.size).toBeLessThanOrEqual(template.height + 1);
      }
    }
  });

  it('kích thước in hợp lệ khi được khai báo', () => {
    for (const template of TEMPLATES) {
      if (!template.printSize) continue;
      expect(template.printSize.widthIn).toBeGreaterThan(0);
      expect(template.printSize.heightIn).toBeGreaterThan(0);
      // Tỷ lệ in phải khớp tỷ lệ pixel, nếu không DPI sẽ sai.
      const printAspect = template.printSize.widthIn / template.printSize.heightIn;
      expect(Math.abs(printAspect - templateAspect(template))).toBeLessThan(0.02);
    }
  });

  it('id không tồn tại quay về template mặc định', () => {
    expect(getTemplate('khong-co').id).toBe('korean-four-cut');
  });

  it('mọi template đều có mô tả', () => {
    for (const template of TEMPLATES) {
      expect(template.description.length).toBeGreaterThan(10);
    }
  });
});
