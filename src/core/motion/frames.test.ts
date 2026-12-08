import { describe, expect, it } from 'vitest';
import { motionSequence, MOTION_MODES, MOTION_CONFIG } from './frames';

describe('thứ tự khung Motion', () => {
  it('GIF đi vòng qua từng ảnh, không lặp một ảnh', () => {
    expect(motionSequence('gif', 4, 6)).toEqual([0, 1, 2, 3, 0, 1]);
  });

  it('Boomerang đi tới rồi đi lui, không lặp hai đầu', () => {
    expect(motionSequence('boomerang', 3, 6)).toEqual([0, 1, 2, 1, 0, 1]);
  });

  it('mọi chế độ có cấu hình fps và số khung hợp lệ', () => {
    for (const mode of MOTION_MODES) {
      const config = MOTION_CONFIG[mode];
      expect(config.fps).toBeGreaterThan(0);
      expect(config.frames).toBeGreaterThanOrEqual(4);
      expect(config.width).toBeGreaterThan(0);
      if (!config.animatedImage) expect(config.height).toBeGreaterThan(0);
    }
  });
});
