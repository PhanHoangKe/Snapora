import { forwardRef } from 'react';
import type { BoothPhase } from '../../core/capture/session';
import type { CameraState } from '../../core/capture/camera';
import { useT } from '../../i18n';
import { Icon } from '../../ui/icons';

interface CameraViewportProps {
  state: CameraState;
  mirror: boolean;
  guides: boolean;
  /** Tỷ lệ khung hình của khung ảnh đầu tiên — dùng làm khung ngắm. */
  aspect: number;
  countdown: number;
  phase: BoothPhase;
  flashKey: number;
  onStart: () => void;
  onUpload: () => void;
  busy: boolean;
}

/** Bốn dấu căn góc kiểu khung ngắm máy ảnh. */
function CropMarks() {
  const corner = 'absolute h-5 w-5 border-night-ink/25';
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-4 hidden sm:block sm:inset-6">
      <span className={`${corner} left-0 top-0 border-l border-t`} />
      <span className={`${corner} right-0 top-0 border-r border-t`} />
      <span className={`${corner} bottom-0 left-0 border-b border-l`} />
      <span className={`${corner} bottom-0 right-0 border-b border-r`} />
    </div>
  );
}

/** Khung ngắm camera cùng các lớp phủ hướng dẫn, đếm ngược và màn trập. */
export const CameraViewport = forwardRef<HTMLVideoElement, CameraViewportProps>(
  function CameraViewport(
    { state, mirror, guides, aspect, countdown, phase, flashKey, onStart, onUpload, busy },
    videoRef,
  ) {
    const t = useT();
    const active = state.status === 'active';
    const counting = phase === 'countdown' && countdown > 0;
    const failed = state.status === 'denied' || state.status === 'unavailable';

    return (
      <div className="relative overflow-hidden bg-night-deep" style={{ aspectRatio: `${aspect}` }}>
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full object-cover transition-opacity duration-500"
          style={{
            transform: mirror ? 'scaleX(-1)' : undefined,
            opacity: active ? 1 : 0,
          }}
          playsInline
          muted
          autoPlay
          aria-label={t('camera.preview')}
        />

        {guides && active ? (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div className="absolute inset-0 grid grid-cols-3 grid-rows-3">
              {Array.from({ length: 9 }).map((_, index) => (
                <div key={index} className="border border-night-ink/10" />
              ))}
            </div>
            <div className="absolute inset-[6%] border border-night-ink/15" />
          </div>
        ) : null}

        {counting ? (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="relative grid place-items-center">
              <span
                key={countdown}
                className="font-display text-[clamp(6rem,18vw,11rem)] leading-none text-night-ink"
                style={{
                  animation: 'rise-in 320ms var(--ease-out-soft) both',
                  textShadow: 'var(--text-shadow-scrim)',
                }}
              >
                {countdown}
              </span>
              <span
                key={`ring-${countdown}`}
                className="pointer-events-none absolute h-[130%] w-[130%] rounded-full border border-accent-lift/50"
                style={{ animation: 'flash-ring 900ms var(--ease-out-soft) both' }}
              />
            </div>
          </div>
        ) : null}

        {flashKey > 0 ? (
          <div
            key={flashKey}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-white"
            style={{ animation: 'shutter 420ms ease-out both' }}
          />
        ) : null}

        {!active ? (
          <div className="absolute inset-0 bg-night-deep">
            {/* Ánh đèn an toàn: nền tối nhưng không phẳng lì. */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{ background: 'var(--safelight)' }}
            />
            <CropMarks />

            <div className="relative flex h-full flex-col items-center justify-center gap-4 px-5 text-center sm:gap-6">
              {state.status === 'requesting' ? (
                <p className="label text-night-ink/70">{t('camera.waitingPermission')}</p>
              ) : (
                <>
                  <div className="grid h-12 w-12 place-items-center rounded-full border border-accent-lift/40 text-accent-lift">
                    <Icon name="camera" size={22} />
                  </div>
                  <div>
                    <p className="font-display text-[1.6rem] leading-tight text-night-ink sm:text-[1.9rem]">
                      {state.status === 'idle' ? t('camera.off') : t('camera.unavailable')}
                    </p>
                    <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-night-ink/70">
                      {state.errorKey ? t(state.errorKey) : t('camera.offBody')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={onStart}
                      disabled={busy}
                      className="inline-flex h-11 items-center gap-2 rounded-full border border-accent-lift bg-accent-lift px-5 text-caption font-medium text-night transition-colors hover:border-accent hover:bg-accent hover:text-accent-ink disabled:opacity-40"
                    >
                      <Icon name="camera" size={15} />
                      {failed ? t('camera.retry') : t('camera.start')}
                    </button>
                    <button
                      type="button"
                      onClick={onUpload}
                      className="inline-flex h-11 items-center gap-2 rounded-full border border-line-night-strong px-5 text-caption font-medium text-night-ink/85 transition-colors hover:border-night-ink hover:text-night-ink"
                    >
                      <Icon name="upload" size={15} />
                      {t('camera.uploadInstead')}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        ) : null}

        {active && state.resolution ? (
          <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2">
            <span className="h-[6px] w-[6px] rounded-full bg-accent-lift" />
            <span className="label-sm tabular text-night-ink/75">
              {state.resolution.width}×{state.resolution.height}
            </span>
          </div>
        ) : null}
      </div>
    );
  },
);
