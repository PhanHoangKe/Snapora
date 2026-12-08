import { useEffect, useRef } from 'react';
import type { OverlayPatch } from '../../../core/document/operations';
import { drawSticker } from '../../../core/render/stickers';
import type {
  Overlay,
  StickerShape,
  TextOverlay,
  SnaporaDocument,
} from '../../../core/types';
import { FONT_LABEL } from '../../../core/render/text';
import { useT } from '../../../i18n';
import type { MessageKey } from '../../../i18n';
import { Segmented, Slider } from '../../../ui/controls';
import { Icon } from '../../../ui/icons';

const STICKERS: StickerShape[] = [
  'heart',
  'star',
  'sparkle',
  'sun',
  'moon',
  'arrow',
  'dot',
  'tape',
  'underline',
];

const STICKER_KEY = {
  heart: 'layers.sticker.heart',
  star: 'layers.sticker.star',
  sparkle: 'layers.sticker.sparkle',
  sun: 'layers.sticker.sun',
  moon: 'layers.sticker.moon',
  arrow: 'layers.sticker.arrow',
  dot: 'layers.sticker.dot',
  tape: 'layers.sticker.tape',
  underline: 'layers.sticker.underline',
} as const satisfies Record<StickerShape, MessageKey>;

const COLORS = ['#FFFFFF', '#342C28', '#A85255', '#715D52', '#FBF3E9', '#F6E8C8'];

interface LayersPanelProps {
  doc: SnaporaDocument;
  selectedOverlayId: string | null;
  onSelectOverlay: (id: string | null) => void;
  onCaption: (caption: string) => void;
  onAddText: () => void;
  onAddSticker: (shape: StickerShape) => void;
  onUpdateOverlay: (id: string, patch: OverlayPatch) => void;
  onRemoveOverlay: (id: string) => void;
  onDuplicateOverlay: (id: string) => void;
}

export function LayersPanel({
  doc,
  selectedOverlayId,
  onSelectOverlay,
  onCaption,
  onAddText,
  onAddSticker,
  onUpdateOverlay,
  onRemoveOverlay,
  onDuplicateOverlay,
}: LayersPanelProps) {
  const t = useT();
  const selected = doc.overlays.find((overlay) => overlay.id === selectedOverlayId) ?? null;

  return (
    <div className="space-y-6">
      <section>
        <label htmlFor="caption" className="label-sm mb-2 block text-ink-3">
          {t('layers.caption')}
        </label>
        <input
          id="caption"
          type="text"
          value={doc.caption}
          maxLength={120}
          onChange={(event) => onCaption(event.target.value)}
          placeholder={t('layers.captionPlaceholder')}
          className="h-10 w-full rounded-sm border border-line-strong bg-paper px-3 text-sm text-ink placeholder:text-ink-3 focus:border-ink focus:outline-none"
        />
        <p className="mt-1.5 text-caption leading-relaxed text-ink-3">
          {t('layers.captionHint')}
        </p>
      </section>

      <section className="border-t border-line pt-5">
        <div className="mb-2 flex items-center justify-between">
          <p className="label-sm text-ink-3">{t('layers.add')}</p>
          <button
            type="button"
            onClick={onAddText}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line-strong px-3 text-label font-medium text-ink-2 transition-colors hover:border-ink hover:text-ink"
          >
            <Icon name="text" size={12} />
            {t('layers.text')}
          </button>
        </div>
        <ul className="grid grid-cols-5 gap-1.5">
          {STICKERS.map((shape) => (
            <li key={shape}>
              <button
                type="button"
                onClick={() => onAddSticker(shape)}
                aria-label={t('layers.addSticker', { shape: t(STICKER_KEY[shape]) })}
                className="grid aspect-square w-full place-items-center rounded-sm border border-line bg-paper text-ink-2 transition-colors hover:border-ink hover:text-ink"
              >
                <StickerGlyph shape={shape} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="border-t border-line pt-5">
        <p className="label-sm mb-2 text-ink-3">{t('layers.list')}</p>
        {doc.overlays.length === 0 ? (
          <p className="text-caption leading-relaxed text-ink-3">{t('layers.empty')}</p>
        ) : (
          <ul className="space-y-1">
            {doc.overlays.map((overlay) => {
              const active = overlay.id === selectedOverlayId;
              return (
                <li key={overlay.id}>
                  <div
                    className={[
                      'flex items-center gap-1 rounded-sm border transition-colors',
                      active
                        ? 'border-accent bg-accent-soft/50'
                        : 'border-transparent hover:bg-paper',
                    ].join(' ')}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectOverlay(overlay.id)}
                      aria-pressed={active}
                      className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left"
                    >
                      <Icon
                        name={overlay.kind === 'text' ? 'text' : 'sparkle'}
                        size={13}
                        className="shrink-0 text-ink-3"
                      />
                      <span className="truncate text-caption text-ink">
                        {overlay.kind === 'text'
                          ? overlay.text || t('layers.textFallback')
                          : t(STICKER_KEY[overlay.shape])}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateOverlay(overlay.id)}
                      aria-label={t('layers.duplicate')}
                      className="p-1.5 text-ink-3 transition-colors hover:text-ink"
                    >
                      <Icon name="layers" size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveOverlay(overlay.id)}
                      aria-label={t('layers.remove')}
                      className="p-1.5 text-ink-3 transition-colors hover:text-accent"
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {selected ? (
        <section className="border-t border-line pt-5">
          <p className="label-sm mb-3 text-ink-3">{t('layers.settings')}</p>
          <OverlayEditor overlay={selected} onUpdate={onUpdateOverlay} />
        </section>
      ) : null}
    </div>
  );
}

function OverlayEditor({
  overlay,
  onUpdate,
}: {
  overlay: Overlay;
  onUpdate: (id: string, patch: OverlayPatch) => void;
}) {
  const t = useT();
  const isText = overlay.kind === 'text';
  const text = isText ? (overlay as TextOverlay) : null;

  return (
    <div className="space-y-3">
      {text ? (
        <>
          <textarea
            value={text.text}
            onChange={(event) => onUpdate(overlay.id, { text: event.target.value })}
            rows={2}
            aria-label={t('layers.textContent')}
            className="w-full resize-none rounded-sm border border-line-strong bg-paper px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none"
          />
          <Segmented
            label={t('layers.typeface')}
            size="sm"
            tone="light"
            value={text.font}
            onChange={(value) => onUpdate(overlay.id, { font: value })}
            options={[
              { value: 'display', label: FONT_LABEL.display },
              { value: 'sans', label: FONT_LABEL.sans },
              { value: 'mono', label: FONT_LABEL.mono },
            ]}
          />
          <Segmented
            label={t('layers.align')}
            size="sm"
            tone="light"
            value={text.align}
            onChange={(value) => onUpdate(overlay.id, { align: value })}
            options={[
              { value: 'left', label: t('layers.alignLeft') },
              { value: 'center', label: t('layers.alignCenter') },
              { value: 'right', label: t('layers.alignRight') },
            ]}
          />
          <div className="flex gap-1.5">
            <ToggleChip
              label={t('layers.uppercase')}
              active={text.uppercase}
              onClick={() => onUpdate(overlay.id, { uppercase: !text.uppercase })}
            />
          </div>
          <Slider
            label={t('layers.tracking')}
            min={-0.05}
            max={0.5}
            step={0.01}
            value={text.tracking}
            onChange={(value) => onUpdate(overlay.id, { tracking: value })}
            format={(value) => `${value.toFixed(2)} em`}
          />
        </>
      ) : null}

      <Slider
        label={t('layers.size')}
        min={8}
        max={400}
        step={1}
        value={overlay.size}
        onChange={(value) => onUpdate(overlay.id, { size: value })}
        format={(value) => `${Math.round(value)} px`}
      />
      <Slider
        label={t('layers.rotation')}
        min={-180}
        max={180}
        step={1}
        value={overlay.rotation}
        onChange={(value) => onUpdate(overlay.id, { rotation: value })}
        format={(value) => `${Math.round(value)}°`}
      />
      <Slider
        label={t('layers.opacity')}
        min={0.05}
        max={1}
        step={0.01}
        value={overlay.opacity}
        onChange={(value) => onUpdate(overlay.id, { opacity: value })}
        format={(value) => `${Math.round(value * 100)}`}
      />

      <div>
        <p className="label-sm mb-1.5 text-ink-3">{t('layers.color')}</p>
        <div className="flex gap-1.5">
          {COLORS.map((color) => (
            <button
              key={color}
              type="button"
              onClick={() => onUpdate(overlay.id, { color })}
              aria-label={t('layers.colorValue', { value: color })}
              aria-pressed={overlay.color === color}
              className={[
                'h-6 w-6 rounded-full border transition-transform',
                overlay.color === color
                  ? 'scale-110 border-accent ring-2 ring-accent/25'
                  : 'border-line-strong hover:scale-105',
              ].join(' ')}
              style={{ background: color }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function ToggleChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={[
        'h-7 rounded-full px-3 text-label font-medium transition-colors',
        active
          ? 'bg-ink text-paper'
          : 'border border-line-strong text-ink-2 hover:border-ink hover:text-ink',
      ].join(' ')}
    >
      {label}
    </button>
  );
}

/** Vẽ sticker bằng đúng hàm dùng khi render ảnh, nên hình hiển thị khớp tuyệt đối. */
function StickerGlyph({ shape }: { shape: StickerShape }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = 24 * dpr;
    canvas.height = 24 * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, 24, 24);
    // Canvas không hiểu từ khoá CSS `currentColor`, phải đọc màu đã tính.
    const color = window.getComputedStyle(canvas).color || '#342C28';
    drawSticker(ctx, shape, 12, 12, 15, color);
  }, [shape]);

  return <canvas ref={ref} style={{ width: 24, height: 24 }} aria-hidden="true" />;
}
