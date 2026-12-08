import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { cameraEnvironmentIssue, CameraController } from '../core/capture/camera';
import type { CameraState } from '../core/capture/camera';
import { BoothSession } from '../core/capture/session';
import type { BoothSnapshot } from '../core/capture/session';
import { playCountdownTick, playShutter, primeAudio } from '../core/capture/shutter';
import { setSlotPhoto, setTemplate } from '../core/document/operations';
import { AppError, describeError } from '../core/errors';
import { countSlots, getTemplate, isKnownTemplate } from '../core/templates';
import { templateName, useI18n } from '../i18n';
import { useStudioDocument, useStudioStore } from '../state/StudioContext';
import { CanvasStage } from '../ui/CanvasStage';
import { FitStage } from '../ui/FitStage';
import { Icon } from '../ui/icons';
import { LanguageToggle } from '../ui/LanguageToggle';
import { useToast } from '../ui/Toast';
import { Wordmark } from '../ui/Wordmark';
import { buttonStyles } from '../ui/Button';
import { CameraViewport } from './booth/CameraViewport';

const MAX_UPLOAD_BYTES = 24 * 1024 * 1024;
const COUNTDOWN_CHOICES = [0, 3, 5, 10] as const;

interface Settings {
  countdown: number;
  autoAdvance: boolean;
  sound: boolean;
  mirror: boolean;
  guides: boolean;
}

const INITIAL_SETTINGS: Settings = {
  countdown: 3,
  autoAdvance: true,
  sound: true,
  mirror: true,
  guides: true,
};

const IDLE_SNAPSHOT: BoothSnapshot = {
  phase: 'idle',
  countdown: 0,
  targetSlot: 0,
  shotsThisRun: 0,
  running: false,
};

async function readImageSize(file: File): Promise<{ width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image-decode-failed'));
    };
    image.src = url;
  });
}

export function BoothPage() {
  const { t, locale } = useI18n();
  const store = useStudioStore();
  const { doc, version } = useStudioDocument();
  const toast = useToast();
  const [searchParams] = useSearchParams();

  const template = useMemo(() => getTemplate(doc.templateId), [doc.templateId]);
  const images = useMemo(() => store.images(), [store, version]);
  const slotCount = countSlots(template);
  const firstSlot = template.layers.find((layer) => layer.kind === 'slot');
  const slotAspect = firstSlot && firstSlot.kind === 'slot' ? firstSlot.w / firstSlot.h : 4 / 3;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<CameraController | null>(null);
  const sessionRef = useRef<BoothSession | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const shootRef = useRef<(slot: number) => Promise<void>>(async () => undefined);

  const [cameraState, setCameraState] = useState<CameraState>({
    status: 'idle',
    devices: [],
    activeDeviceId: null,
    errorKey: null,
    resolution: null,
  });
  const [snapshot, setSnapshot] = useState<BoothSnapshot>(IDLE_SNAPSHOT);
  const [settings, setSettings] = useState<Settings>(INITIAL_SETTINGS);
  const [flashKey, setFlashKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [envIssue] = useState(() => cameraEnvironmentIssue());
  // Giữ bản dịch mới nhất cho handler nằm trong effect chỉ chạy một lần.
  const tRef = useRef(t);
  tRef.current = t;

  const filled = doc.slots.filter((slot) => slot.photoId).length;
  const allFilled = filled >= slotCount;
  const nextEmptySlot = doc.slots.findIndex((slot) => !slot.photoId);

  // Áp template từ URL một lần khi vào booth.
  useEffect(() => {
    const requested = searchParams.get('template');
    if (requested && isKnownTemplate(requested) && requested !== store.document.templateId) {
      store.update((current) => setTemplate(current, requested));
    }
    // Chỉ chạy khi tham số template thay đổi.
  }, [searchParams, store]);

  // Vòng đời camera gắn với vòng đời trang.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const controller = new CameraController(video);
    controllerRef.current = controller;
    const unsubscribe = controller.subscribe(setCameraState);
    return () => {
      unsubscribe();
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Phiên chụp: mọi timer nằm trong BoothSession.
  useEffect(() => {
    const session = new BoothSession(
      {
        slotCount,
        countdownSeconds: settings.countdown,
        autoAdvance: settings.autoAdvance,
        betweenDelayMs: 850,
      },
      {
        onSnapshot: setSnapshot,
        onCountdownTick: () => {
          if (settings.sound) playCountdownTick();
        },
        onShoot: (slot) => shootRef.current(slot),
        onError: (error) => {
          const described = describeError(error);
          toast.notifyError(tRef.current(described.code, described.params));
        },
      },
    );
    sessionRef.current = session;
    return () => {
      session.dispose();
      sessionRef.current = null;
    };
    // Khởi tạo một lần; cấu hình được cập nhật qua effect bên dưới.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sessionRef.current?.setOptions({
      slotCount,
      countdownSeconds: settings.countdown,
      autoAdvance: settings.autoAdvance,
    });
  }, [slotCount, settings.countdown, settings.autoAdvance]);

  const shoot = useCallback(
    async (slot: number) => {
      const controller = controllerRef.current;
      if (!controller || cameraState.status !== 'active') {
        throw new AppError('error.cameraNotReady');
      }
      setFlashKey((key) => key + 1);
      if (settings.sound) playShutter();

      const shot = await controller.capture(settings.mirror);
      const current = store.document;
      const asset = await store.addPhoto(shot.blob, {
        sessionId: current.id,
        slotIndex: slot,
        width: shot.width,
        height: shot.height,
        source: 'camera',
        mirrored: shot.mirrored,
      });
      store.update((d) => setSlotPhoto(d, slot, asset.id));
    },
    [cameraState.status, settings.mirror, settings.sound, store],
  );

  shootRef.current = shoot;

  const startCamera = useCallback(async () => {
    primeAudio();
    setBusy(true);
    try {
      await controllerRef.current?.start();
    } finally {
      setBusy(false);
    }
  }, []);

  const handleShutter = useCallback(() => {
    const session = sessionRef.current;
    if (!session || cameraState.status !== 'active' || busy) return;
    primeAudio();

    if (snapshot.running) {
      session.cancel();
      return;
    }

    const target = nextEmptySlot === -1 ? 0 : nextEmptySlot;
    if (settings.autoAdvance) session.startSequential(target);
    else session.startSingle(target);
  }, [busy, cameraState.status, nextEmptySlot, settings.autoAdvance, snapshot.running]);

  const handleRetake = useCallback(
    (slot: number) => {
      if (cameraState.status !== 'active') {
        void startCamera();
        return;
      }
      primeAudio();
      sessionRef.current?.startSingle(slot);
    },
    [cameraState.status, startCamera],
  );

  const handleFiles = useCallback(
    async (list: FileList | null) => {
      if (!list || list.length === 0) return;
      const files = Array.from(list).filter((file) => file.type.startsWith('image/'));
      if (files.length === 0) {
        toast.notifyError(t('booth.uploadOnlyImages'));
        return;
      }

      for (const file of files) {
        if (file.size > MAX_UPLOAD_BYTES) {
          toast.notifyError(t('booth.uploadTooLarge', { name: file.name }));
          continue;
        }
        const current = store.document;
        const slot = current.slots.findIndex((item) => !item.photoId);
        if (slot === -1) {
          toast.notify(t('booth.noEmptyFrame'));
          break;
        }
        try {
          const size = await readImageSize(file);
          const asset = await store.addPhoto(file, {
            sessionId: current.id,
            slotIndex: slot,
            width: size.width,
            height: size.height,
            source: 'upload',
            mirrored: false,
          });
          store.update((d) => setSlotPhoto(d, slot, asset.id));
        } catch {
          toast.notifyError(t('booth.uploadFailed', { name: file.name }));
        }
      }
    },
    [store, t, toast],
  );

  // Tạm dừng video khi chuyển tab để không giữ tài nguyên không cần thiết.
  useEffect(() => {
    const onVisibility = () => {
      const video = videoRef.current;
      if (!video) return;
      if (document.hidden) video.pause();
      else if (cameraState.status === 'active') void video.play().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [cameraState.status]);

  // Space/Enter để chụp khi camera đang bật.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' && event.code !== 'Enter') return;
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(target.tagName)) return;
      event.preventDefault();
      handleShutter();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleShutter]);

  const toggleFullscreen = useCallback(async () => {
    const element = stageRef.current;
    if (!element) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await element.requestFullscreen();
    } catch {
      toast.notifyError(t('booth.fullscreenBlocked'));
    }
  }, [t, toast]);

  const cycleCountdown = () => {
    const index = COUNTDOWN_CHOICES.indexOf(
      settings.countdown as (typeof COUNTDOWN_CHOICES)[number],
    );
    const next = COUNTDOWN_CHOICES[(index + 1) % COUNTDOWN_CHOICES.length] ?? 3;
    setSettings((current) => ({ ...current, countdown: next }));
  };

  const cameraActive = cameraState.status === 'active';
  const canShoot = cameraActive && !busy;
  const countdownLabel =
    settings.countdown === 0
      ? t('booth.timerOff')
      : t('booth.timerValue', { seconds: settings.countdown });

  return (
    <div className="flex min-h-dvh flex-col bg-paper">
      <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-4 px-4 md:px-6">
          <div className="flex items-center gap-3">
            <Wordmark size="sm" />
            <span className="hidden h-4 w-px bg-line sm:block" />
            <span className="label-sm hidden text-ink-3 sm:block">{t('booth.label')}</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="mr-1 hidden text-caption text-ink-3 md:inline">
              {templateName(locale, template.id, template.name)}
            </span>
            <LanguageToggle />
            <span className="hidden sm:inline-flex">
              <Link to="/studio" className={buttonStyles('ghost', 'sm')}>
                {t('booth.studio')}
                <Icon name="arrow-up-right" size={12} />
              </Link>
            </span>
            <Link
              to="/studio"
              aria-label={t('booth.studio')}
              className="grid h-9 w-9 place-items-center rounded-full border border-line-strong text-ink-2 transition-colors hover:border-ink hover:text-ink sm:hidden"
            >
              <Icon name="arrow-up-right" size={14} />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-6 px-4 py-5 md:px-6 md:py-8 lg:flex-row lg:gap-8">
        <section className="flex min-w-0 flex-1 flex-col gap-4" ref={stageRef}>
          {envIssue ? (
            <p className="rounded-sm border border-accent/25 bg-accent-soft px-3 py-2 text-caption text-accent-hover">
              {t(envIssue)}
            </p>
          ) : null}

          <div className="relative overflow-hidden rounded-lg border border-night/10 bg-night-deep shadow-lift">
            <CameraViewport
              ref={videoRef}
              state={cameraState}
              mirror={settings.mirror}
              guides={settings.guides}
              aspect={slotAspect}
              countdown={snapshot.countdown}
              phase={snapshot.phase}
              flashKey={flashKey}
              onStart={() => void startCamera()}
              onUpload={() => fileInputRef.current?.click()}
              busy={busy}
            />

            {snapshot.running ? (
              <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-full border border-accent-lift/40 bg-night/70 px-3 py-1.5 backdrop-blur-sm">
                <span className="h-[6px] w-[6px] animate-pulse rounded-full bg-accent-lift" />
                <span className="label-sm text-night-ink/85">
                  {snapshot.phase === 'capturing'
                    ? t('booth.phaseExposing')
                    : t('booth.phaseCounting')}
                </span>
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-1 items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong px-4 text-caption font-medium text-ink-2 transition-colors hover:border-ink hover:text-ink"
              >
                <Icon name="upload" size={14} />
                <span className="hidden sm:inline">{t('booth.upload')}</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={t('booth.fullscreen')}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line-strong text-ink-2 transition-colors hover:border-ink hover:text-ink"
              >
                <Icon name="expand" size={15} />
              </button>
            </div>

            <button
              type="button"
              onClick={handleShutter}
              disabled={!canShoot && !snapshot.running}
              aria-label={snapshot.running ? t('booth.stopCountdown') : t('booth.shutter')}
              className="group relative grid h-[78px] w-[78px] place-items-center rounded-full border border-line-strong bg-card shadow-print transition-[border-color,transform] hover:border-accent/60 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span
                className={[
                  'block h-[60px] w-[60px] rounded-full transition-transform duration-200',
                  snapshot.running
                    ? 'bg-ink/15'
                    : 'bg-accent group-hover:scale-[1.05] group-active:scale-95',
                ].join(' ')}
              />
              {snapshot.running ? (
                <span className="absolute h-[14px] w-[14px] rounded-[2px] bg-ink" />
              ) : null}
            </button>

            <div className="flex flex-1 items-center justify-end gap-2">
              <span className="label-mono tabular text-ink-3">
                {filled}/{slotCount}
              </span>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(event) => {
              void handleFiles(event.target.files);
              event.target.value = '';
            }}
          />
        </section>

        <aside className="w-full shrink-0 lg:w-[380px] xl:w-[420px]">
          <div className="rounded-lg border border-line bg-card p-5 shadow-print md:p-6">
            <div className="space-y-6">
              <div>
                <div className="mb-3 flex items-baseline justify-between">
                  <h2 className="label-sm text-ink-3">{t('booth.strip')}</h2>
                  <span className="label-mono text-ink-3">
                    {filled}/{slotCount}
                  </span>
                </div>

                <div className="flex items-start gap-4">
                  <div className="h-[288px] w-[96px] shrink-0 overflow-hidden rounded-[4px] shadow-print">
                    <FitStage aspect={template.width / template.height}>
                      <div className="h-full w-full">
                        <CanvasStage
                          doc={doc}
                          template={template}
                          photos={images}
                          showEmptySlots
                          filterMaxEdge={640}
                        />
                      </div>
                    </FitStage>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="label-sm mb-2 text-ink-3">{t('booth.frames')}</p>
                    <ul className="grid grid-cols-2 gap-1.5">
                      {doc.slots.map((slot, index) => {
                        const url = slot.photoId ? store.getPhotoUrl(slot.photoId) : null;
                        const isTarget = snapshot.targetSlot === index && snapshot.running;
                        return (
                          <li key={index}>
                            <button
                              type="button"
                              onClick={() => handleRetake(index)}
                              className={[
                                'relative block aspect-[4/3] w-full overflow-hidden rounded-[4px] border transition-colors',
                                isTarget
                                  ? 'border-accent'
                                  : slot.photoId
                                    ? 'border-line-strong hover:border-ink'
                                    : 'border-dashed border-line-strong hover:border-ink',
                              ].join(' ')}
                              aria-label={t(
                                slot.photoId ? 'booth.frameRetake' : 'booth.frameShoot',
                                { index: String(index + 1).padStart(2, '0') },
                              )}
                            >
                              {url ? (
                                <img src={url} alt="" className="h-full w-full object-cover" />
                              ) : (
                                <span className="grid h-full w-full place-items-center bg-sand/50 text-ink-3">
                                  <Icon name="plus" size={14} />
                                </span>
                              )}
                              <span
                                aria-hidden="true"
                                className="absolute bottom-1 left-1.5 rounded-full bg-card/80 px-1.5 py-0.5 font-mono text-[0.5rem] text-ink-2 backdrop-blur-sm"
                              >
                                {String(index + 1).padStart(2, '0')}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="mt-2 text-label leading-relaxed text-ink-3">
                      {t('booth.retakeHint')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-1 border-t border-line pt-5">
                <h2 className="label-sm mb-3 text-ink-3">{t('booth.settings')}</h2>

                <SettingRow
                  label={t('booth.timer')}
                  value={countdownLabel}
                  onClick={cycleCountdown}
                  hint={t('booth.timerHint')}
                />
                <SettingRow
                  label={t('booth.sequence')}
                  value={settings.autoAdvance ? t('booth.sequenceAuto') : t('booth.sequenceManual')}
                  onClick={() =>
                    setSettings((current) => ({ ...current, autoAdvance: !current.autoAdvance }))
                  }
                  hint={
                    settings.autoAdvance ? t('booth.sequenceAutoHint') : t('booth.sequenceManualHint')
                  }
                />
                <SettingRow
                  label={t('booth.sound')}
                  value={settings.sound ? t('common.on') : t('common.off')}
                  onClick={() => setSettings((current) => ({ ...current, sound: !current.sound }))}
                />
                <SettingRow
                  label={t('booth.mirror')}
                  value={settings.mirror ? t('common.on') : t('common.off')}
                  onClick={() => setSettings((current) => ({ ...current, mirror: !current.mirror }))}
                />
                <SettingRow
                  label={t('booth.guides')}
                  value={settings.guides ? t('common.on') : t('common.off')}
                  onClick={() => setSettings((current) => ({ ...current, guides: !current.guides }))}
                />
              </div>

              <div className="border-t border-line pt-5">
                <Link
                  to="/studio"
                  className={`${buttonStyles(allFilled ? 'accent' : 'primary', 'md')} w-full`}
                >
                  {allFilled ? t('booth.continueToStudio') : t('booth.openStudio')}
                  <Icon name="arrow-up-right" size={13} />
                </Link>
                <p className="mt-3 text-label leading-relaxed text-ink-3">
                  {allFilled ? t('booth.allCaptured') : t('booth.partialNote')}
                </p>
              </div>
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}

function SettingRow({
  label,
  value,
  onClick,
  hint,
}: {
  label: string;
  value: string;
  onClick: () => void;
  hint?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center justify-between gap-3 border-b border-line py-2.5 text-left transition-colors last:border-b-0"
    >
      <span className="text-caption text-ink-2 transition-colors group-hover:text-ink">{label}</span>
      <span className="flex items-center gap-2">
        {hint ? (
          <span className="hidden text-label text-ink-3 sm:inline">{hint}</span>
        ) : null}
        <span className="rounded-full bg-sand px-2.5 py-1 text-label font-medium text-ink-2 transition-colors group-hover:bg-sand-deep">
          {value}
        </span>
      </span>
    </button>
  );
}
