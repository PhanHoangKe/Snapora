import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoothSession } from './session';
import type { BoothSnapshot } from './session';

function setup(overrides: Partial<{ slotCount: number; countdownSeconds: number; autoAdvance: boolean }> = {}) {
  const shots: number[] = [];
  const snapshots: BoothSnapshot[] = [];
  const session = new BoothSession(
    {
      slotCount: overrides.slotCount ?? 3,
      countdownSeconds: overrides.countdownSeconds ?? 2,
      autoAdvance: overrides.autoAdvance ?? true,
      betweenDelayMs: 500,
    },
    {
      onSnapshot: (snapshot) => snapshots.push(snapshot),
      onShoot: async (slot) => {
        shots.push(slot);
      },
    },
  );
  return { session, shots, snapshots };
}

describe('BoothSession', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('đếm ngược rồi chụp đúng khung đầu tiên', async () => {
    const { session, shots, snapshots } = setup();
    session.startSequential(0);

    expect(session.getSnapshot().phase).toBe('countdown');
    expect(session.getSnapshot().countdown).toBe(2);

    await vi.advanceTimersByTimeAsync(1000);
    expect(session.getSnapshot().countdown).toBe(1);
    expect(shots).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1000);
    expect(shots).toEqual([0]);

    const phases = snapshots.map((s) => s.phase);
    expect(phases).toContain('capturing');
    session.dispose();
  });

  it('chụp tuần tự hết các khung rồi kết thúc', async () => {
    const { session, shots } = setup({ slotCount: 3 });
    session.startSequential(0);

    for (let i = 0; i < 3; i += 1) {
      await vi.advanceTimersByTimeAsync(2000);
      await vi.advanceTimersByTimeAsync(500);
    }

    expect(shots).toEqual([0, 1, 2]);
    expect(session.getSnapshot().phase).toBe('done');
    expect(session.getSnapshot().running).toBe(false);
    session.dispose();
  });

  it('tắt tự động chuyển khung thì dừng sau một ảnh', async () => {
    const { session, shots } = setup({ slotCount: 4, autoAdvance: false });
    session.startSequential(0);

    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(2000);

    expect(shots).toEqual([0]);
    expect(session.getSnapshot().phase).toBe('done');
    session.dispose();
  });

  it('countdown 0 thì chụp ngay', async () => {
    const { session, shots } = setup({ countdownSeconds: 0 });
    session.startSequential(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(shots).toEqual([1]);
    session.dispose();
  });

  it('huỷ giữa chừng thì không chụp thêm', async () => {
    const { session, shots } = setup({ slotCount: 4 });
    session.startSequential(0);

    await vi.advanceTimersByTimeAsync(2000);
    expect(shots).toEqual([0]);

    session.cancel();
    expect(session.getSnapshot().phase).toBe('idle');

    await vi.advanceTimersByTimeAsync(10000);
    expect(shots).toEqual([0]);
    session.dispose();
  });

  it('không chụp chồng khi một lần chụp còn đang chạy', async () => {
    const deferred: { resolve: (() => void) | null } = { resolve: null };
    const shots: number[] = [];
    const session = new BoothSession(
      { slotCount: 2, countdownSeconds: 0, autoAdvance: false, betweenDelayMs: 10 },
      {
        onSnapshot: () => {},
        onShoot: (slot) =>
          new Promise<void>((resolve) => {
            shots.push(slot);
            deferred.resolve = resolve;
          }),
      },
    );

    session.startSingle(0);
    await vi.advanceTimersByTimeAsync(0);
    session.startSingle(1);
    await vi.advanceTimersByTimeAsync(0);

    expect(shots).toEqual([0]);
    deferred.resolve?.();
    await vi.advanceTimersByTimeAsync(0);
    session.dispose();
  });

  it('đếm ngược phát tín hiệu cho từng giây', async () => {
    const ticks: number[] = [];
    const session = new BoothSession(
      { slotCount: 1, countdownSeconds: 3, autoAdvance: false, betweenDelayMs: 10 },
      {
        onSnapshot: () => {},
        onShoot: async () => undefined,
        onCountdownTick: (remaining) => ticks.push(remaining),
      },
    );
    session.startSequential(0);
    await vi.advanceTimersByTimeAsync(3000);
    expect(ticks).toEqual([2, 1]);
    session.dispose();
  });

  it('không làm gì sau khi dispose', async () => {
    const { session, shots } = setup({ countdownSeconds: 1 });
    session.startSequential(0);
    session.dispose();
    await vi.advanceTimersByTimeAsync(5000);
    expect(shots).toEqual([]);
  });
});
