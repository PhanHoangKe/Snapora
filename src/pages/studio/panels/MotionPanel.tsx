import { useEffect, useRef, useState } from 'react';
import { downloadBlob } from '../../../core/export/encode';
import type { FilterCache } from '../../../core/render/filterCache';
import {
  buildMotionFrames,
  MOTION_CONFIG,
  MOTION_MODES,
} from '../../../core/motion/frames';
import type { MotionFrame, MotionMode } from '../../../core/motion/frames';
import { encodeGif } from '../../../core/motion/gif';
import { encodeVideo, supportedVideoFormats } from '../../../core/motion/video';
import type { SnaporaDocument } from '../../../core/types';
import { useI18n } from '../../../i18n';
import type { MessageKey } from '../../../i18n';
import { buttonStyles } from '../../../ui/Button';
import { Icon } from '../../../ui/icons';

const MODE_LABEL: Record<MotionMode, MessageKey> = {
  gif: 'motion.mode.gif',
  boomerang: 'motion.mode.boomerang',
  strip: 'motion.mode.strip',
  video: 'motion.mode.video',
  cinematic: 'motion.mode.cinematic',
  social: 'motion.mode.social',
};

interface MotionPanelProps {
  doc: SnaporaDocument;
  images: ReadonlyMap<string, CanvasImageSource>;
  filterCache?: FilterCache;
  locale: 'vi' | 'en';
}

export function MotionPanel({ doc, images, filterCache, locale }: MotionPanelProps) {
  const { t, formatNumber: format } = useI18n();
  const [mode, setMode] = useState<MotionMode>('gif');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [frameCount, setFrameCount] = useState(0);
  const [error, setError] = useState<MessageKey | null>(null);
  const framesRef = useRef<MotionFrame[]>([]);
  const pendingReleaseRef = useRef<MotionFrame[]>([]);
  const busyRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const releaseFrames = (frames: MotionFrame[]): void => {
    for (const frame of frames) frame.release();
  };
  const config = MOTION_CONFIG[mode];
  const videoFormats = supportedVideoFormats();

  useEffect(() => {
    releaseFrames(framesRef.current);
    framesRef.current = buildMotionFrames({
      doc,
      images,
      filterCache,
      locale,
      mode,
    });
    const first = framesRef.current[0];
    const canvas = canvasRef.current;
    if (canvas && first) {
      canvas.width = first.canvas.width;
      canvas.height = first.canvas.height;
      canvas.getContext('2d')?.drawImage(first.canvas, 0, 0);
    }
    setFrameCount(framesRef.current.length);
    setDone(0);
    setError(null);
    return () => {
      // Đang mã hoá thì không được đặt width=0 của canvas — GIF/Video sẽ đọc
      // phải khung rỗng. Giữ khung cũ cho tới khi render() kết thúc.
      if (busyRef.current) pendingReleaseRef.current.push(...framesRef.current);
      else releaseFrames(framesRef.current);
      framesRef.current = [];
    };
  }, [doc, images, filterCache, locale, mode]);

  // Canvas xem trước chỉ được mount sau khi đã có frame, nên lần vẽ trong effect
  // dựng frame chạy trước lúc nó tồn tại. Vẽ lại khi số frame đổi để tránh khung đen.
  useEffect(() => {
    const first = framesRef.current[0];
    const canvas = canvasRef.current;
    if (!first || !canvas) return;
    canvas.width = first.canvas.width;
    canvas.height = first.canvas.height;
    canvas.getContext('2d')?.drawImage(first.canvas, 0, 0);
  }, [frameCount]);

  const render = async (): Promise<void> => {
    const frames = framesRef.current;
    if (frames.length === 0) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      if (config.animatedImage) {
        const blob = encodeGif(
          frames.map((frame) => frame.canvas),
          config.fps,
        );
        downloadBlob(blob, `snapora-${mode}.gif`);
      } else {
        const format = videoFormats[0];
        if (!format) {
          setError('motion.unsupportedVideo');
          return;
        }
        const blob = await encodeVideo(
          frames.map((frame) => frame.canvas),
          config.fps,
          format,
        );
        if (!blob) {
          setError('motion.unsupportedVideo');
          return;
        }
        downloadBlob(blob, `snapora-${mode}.${format.extension}`);
      }
      setDone(frames.length);
    } finally {
      busyRef.current = false;
      releaseFrames(pendingReleaseRef.current);
      pendingReleaseRef.current = [];
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="label-sm text-ink-3">{t('motion.title')}</p>
        <p className="mt-2 text-caption leading-relaxed text-ink-2">{t('motion.hint')}</p>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {MOTION_MODES.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={mode === item}
            onClick={() => setMode(item)}
            className={[
              'rounded-sm border px-2.5 py-2 text-left text-label font-medium transition-colors',
              mode === item
                ? 'border-ink bg-ink text-paper'
                : 'border-line bg-paper text-ink-2 hover:border-ink hover:text-ink',
            ].join(' ')}
          >
            {t(MODE_LABEL[item])}
          </button>
        ))}
      </div>

      {frameCount > 0 ? (
        <>
          <div className="flex items-center justify-center rounded-sm border border-line bg-ink p-2">
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={t('motion.previewAlt')}
              className="max-h-64 w-auto max-w-full object-contain"
            />
          </div>
          <p className="tabular font-mono text-label uppercase tracking-[0.14em] text-ink-3">
            {t('motion.frames', {
              count: format(frameCount),
              fps: format(config.fps),
            })}
          </p>
          <button
            type="button"
            onClick={() => void render()}
            disabled={busy}
            className={buttonStyles('primary', 'md')}
          >
            <Icon name="download" size={13} />
            {busy ? t('motion.rendering') : t('motion.render')}
          </button>
          {done > 0 ? (
            <p className="text-caption text-ink-2" role="status">
              {t('motion.done', { count: format(done) })}
            </p>
          ) : null}
        </>
      ) : (
        <p className="rounded-sm border border-dashed border-line-strong p-4 text-caption leading-relaxed text-ink-3">
          {t('motion.noPhotos')}
        </p>
      )}

      {error ? (
        <p className="text-caption leading-relaxed text-accent" role="alert">
          {t(error)}
        </p>
      ) : null}
    </div>
  );
}
