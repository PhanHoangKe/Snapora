/**
 * Điều phối phiên chụp.
 *
 * Mọi timer của booth nằm trong lớp này. Không có setTimeout/setInterval nào ở UI,
 * nên không thể xảy ra hai đếm ngược song song hoặc chụp chồng lên nhau.
 */

export type BoothPhase = 'idle' | 'countdown' | 'capturing' | 'between' | 'done';

export interface BoothSnapshot {
  phase: BoothPhase;
  /** Số giây còn lại khi đang đếm ngược. */
  countdown: number;
  /** Khung sẽ nhận ảnh tiếp theo. */
  targetSlot: number;
  /** Số ảnh đã chụp trong lượt chạy hiện tại. */
  shotsThisRun: number;
  running: boolean;
}

export interface BoothOptions {
  slotCount: number;
  countdownSeconds: number;
  /** Tự chuyển sang khung tiếp theo sau mỗi lần chụp. */
  autoAdvance: boolean;
  /** Thời gian nghỉ giữa hai lần chụp, ms. */
  betweenDelayMs: number;
}

export interface BoothHandlers {
  onSnapshot: (snapshot: BoothSnapshot) => void;
  /** Trả về Promise để session biết khi nào ảnh đã sẵn sàng. */
  onShoot: (slotIndex: number) => Promise<void>;
  onCountdownTick?: (remaining: number) => void;
  /** Lỗi khi chụp (mất camera, hết quyền…) — session dừng lượt và báo lên UI. */
  onError?: (error: unknown) => void;
}

const IDLE: BoothSnapshot = {
  phase: 'idle',
  countdown: 0,
  targetSlot: 0,
  shotsThisRun: 0,
  running: false,
};

export class BoothSession {
  private options: BoothOptions;
  private readonly handlers: BoothHandlers;
  private snapshot: BoothSnapshot = { ...IDLE };
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private delayId: ReturnType<typeof setTimeout> | null = null;
  private runId = 0;
  private capturing = false;
  private disposed = false;
  /** Chế độ của lượt đang chạy: chụp tuần tự hay chỉ một khung. */
  private sequential = false;

  constructor(options: BoothOptions, handlers: BoothHandlers) {
    this.options = options;
    this.handlers = handlers;
  }

  getSnapshot(): BoothSnapshot {
    return this.snapshot;
  }

  private emit(patch: Partial<BoothSnapshot>): void {
    if (this.disposed) return;
    this.snapshot = { ...this.snapshot, ...patch };
    this.handlers.onSnapshot(this.snapshot);
  }

  setOptions(patch: Partial<BoothOptions>): void {
    this.options = { ...this.options, ...patch };
  }

  private clearTimers(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (this.delayId !== null) {
      clearTimeout(this.delayId);
      this.delayId = null;
    }
  }

  /** Bắt đầu chụp lần lượt từ một khung cho tới hết. */
  startSequential(fromSlot: number): void {
    this.begin(fromSlot, true);
  }

  /** Chụp một khung duy nhất (dùng cho "chụp lại"). */
  startSingle(slotIndex: number): void {
    this.begin(slotIndex, false);
  }

  private begin(fromSlot: number, sequential: boolean): void {
    if (this.disposed) return;
    if (this.capturing) return;
    this.clearTimers();
    this.runId += 1;
    this.sequential = sequential;

    const slot = Math.max(0, Math.min(fromSlot, this.options.slotCount - 1));
    this.emit({
      phase: 'countdown',
      targetSlot: slot,
      countdown: this.options.countdownSeconds,
      shotsThisRun: 0,
      running: true,
    });

    if (this.options.countdownSeconds <= 0) {
      void this.fire(slot);
      return;
    }
    this.startCountdown(slot);
  }

  private startCountdown(slot: number): void {
    this.clearTimers();
    const token = this.runId;
    let remaining = this.options.countdownSeconds;
    this.emit({ phase: 'countdown', countdown: remaining, targetSlot: slot });

    this.intervalId = setInterval(() => {
      if (token !== this.runId) return;
      remaining -= 1;
      if (remaining > 0) {
        this.emit({ countdown: remaining });
        this.handlers.onCountdownTick?.(remaining);
        return;
      }
      if (this.intervalId !== null) {
        clearInterval(this.intervalId);
        this.intervalId = null;
      }
      this.emit({ countdown: 0 });
      void this.fire(slot);
    }, 1000);
  }

  private async fire(slot: number): Promise<void> {
    if (this.capturing || this.disposed) return;
    const token = this.runId;
    this.capturing = true;
    this.emit({ phase: 'capturing', countdown: 0, targetSlot: slot });

    try {
      await this.handlers.onShoot(slot);
    } catch (error) {
      // Không để lỗi chụp biến thành unhandled rejection: dừng lượt và báo UI.
      this.handlers.onError?.(error);
      this.capturing = false;
      this.cancel();
      return;
    } finally {
      this.capturing = false;
    }

    // Lượt chạy đã bị huỷ hoặc thay thế trong lúc chờ ảnh.
    if (token !== this.runId || this.disposed) return;

    const nextShots = this.snapshot.shotsThisRun + 1;
    const nextSlot = slot + 1;
    const hasMore = this.sequential && this.options.autoAdvance && nextSlot < this.options.slotCount;

    if (!hasMore) {
      this.emit({ phase: 'done', shotsThisRun: nextShots, running: false, targetSlot: nextSlot });
      return;
    }

    this.emit({ phase: 'between', shotsThisRun: nextShots, targetSlot: nextSlot, running: true });
    this.delayId = setTimeout(() => {
      if (token !== this.runId) return;
      this.delayId = null;
      this.startCountdown(nextSlot);
    }, this.options.betweenDelayMs);
  }

  /** Huỷ lượt chạy hiện tại. Ảnh đã chụp vẫn được giữ. */
  cancel(): void {
    this.runId += 1;
    this.clearTimers();
    this.sequential = false;
    this.emit({ phase: 'idle', countdown: 0, running: false });
  }

  reset(): void {
    this.cancel();
    this.emit({ ...IDLE });
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimers();
  }
}
