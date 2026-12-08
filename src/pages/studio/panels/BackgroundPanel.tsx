/**
 * BackgroundPanel — tab "Nền" trong Studio.
 *
 * Cho phép người dùng:
 * - Chọn loại nền: theo khung, màu trơn, gradient, ảnh tải lên, trong suốt
 * - Điều chỉnh màu, gradient, blur, dim
 * - Bật/tắt và chỉnh viền khung tác phẩm (FrameSpec)
 * - Tải ảnh lên dưới dạng lớp ảnh tự do (photoLayer)
 */

import { useRef } from 'react';
import type { BackgroundSpec, FrameSpec, PhotoId, SnaporaDocument } from '../../../core/types';
import type { Template } from '../../../core/templates/types';
import { useT } from '../../../i18n';
import { Slider, Segmented } from '../../../ui/controls';
import { Icon } from '../../../ui/icons';

// Bảng màu nền gợi ý
const BG_SOLID_PRESETS = [
  '#FBF6EE', '#FFFFFF', '#111111', '#1E1E2E',
  '#F2D3D6', '#E8E0F2', '#DFE9D7', '#F6E8C8',
  '#0E1F1A', '#2A2320', '#3B1F2B', '#1C2340',
];

const BG_GRADIENT_PRESETS: Array<{ from: string; to: string; angle: number; label: string }> = [
  { from: '#FBF6EE', to: '#EADFD2', angle: 135, label: 'Warm Paper' },
  { from: '#E8E0F2', to: '#F2D3D6', angle: 160, label: 'Lilac Rose' },
  { from: '#0E1F1A', to: '#1C3A32', angle: 135, label: 'Deep Forest' },
  { from: '#17110E', to: '#2E1F1A', angle: 160, label: 'Dark Room' },
  { from: '#DFE9D7', to: '#F6E8C8', angle: 120, label: 'Garden' },
  { from: '#1C2340', to: '#2A2320', angle: 160, label: 'Night Blue' },
];

// Preset viền
const FRAME_COLOR_PRESETS = [
  '#FDFCF7', '#FFFFFF', '#F2D3D6', '#E8E0F2',
  '#111111', '#342C28', '#A85255', '#DFE9D7',
];

interface BackgroundPanelProps {
  doc: SnaporaDocument;
  template: Template;
  photos: ReadonlyMap<PhotoId, CanvasImageSource>;
  onChangeBackground: (patch: Partial<BackgroundSpec>) => void;
  onChangeFrame: (patch: Partial<FrameSpec>) => void;
  /** Upload ảnh để dùng làm nền — callback trả về photoId đã lưu. */
  onAddBgPhoto: (file: File) => Promise<string | null>;
}

export function BackgroundPanel({
  doc,
  onChangeBackground,
  onChangeFrame,
  onAddBgPhoto,
}: BackgroundPanelProps) {
  const t = useT();
  const bg = doc.background;
  const frame = doc.frame;
  const bgFileRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="space-y-6">
      {/* ---- Loại nền ---- */}
      <section>
        <p className="label-sm mb-3 text-ink-3">{t('background.kind')}</p>
        <div className="grid grid-cols-5 gap-1.5">
          {(['template', 'solid', 'gradient', 'image', 'transparent'] as BackgroundSpec['kind'][]).map(
            (kind) => {
              const active = bg.kind === kind;
              const labels: Record<BackgroundSpec['kind'], string> = {
                template: t('background.kindTemplate'),
                solid: t('background.kindSolid'),
                gradient: t('background.kindGradient'),
                image: t('background.kindImage'),
                transparent: t('background.kindTransparent'),
              };
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => onChangeBackground({ kind })}
                  aria-pressed={active}
                  className={[
                    'flex flex-col items-center gap-1 rounded-sm border p-2 transition-colors',
                    active
                      ? 'border-accent bg-accent-soft/50 text-accent-hover'
                      : 'border-line bg-paper text-ink-3 hover:border-line-strong hover:text-ink-2',
                  ].join(' ')}
                >
                  <KindIcon kind={kind} />
                  <span className="label-sm text-center leading-tight">{labels[kind]}</span>
                </button>
              );
            },
          )}
        </div>
      </section>

      {/* ---- Màu trơn ---- */}
      {bg.kind === 'solid' ? (
        <section className="border-t border-line pt-5">
          <p className="label-sm mb-2 text-ink-3">{t('background.solidColor')}</p>
          <div className="flex flex-wrap gap-1.5">
            {BG_SOLID_PRESETS.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => onChangeBackground({ color })}
                aria-pressed={bg.color === color}
                aria-label={color}
                className={[
                  'h-7 w-7 rounded-full border-2 transition-transform hover:scale-110',
                  bg.color === color
                    ? 'border-accent ring-2 ring-accent/25 scale-110'
                    : 'border-line-strong',
                ].join(' ')}
                style={{ background: color }}
              />
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <label htmlFor="bg-color-input" className="label-sm shrink-0 text-ink-3">
              {t('background.customColor')}
            </label>
            <input
              id="bg-color-input"
              type="color"
              value={bg.color}
              onChange={(e) => onChangeBackground({ color: e.target.value })}
              className="h-8 w-10 cursor-pointer rounded border border-line bg-paper"
            />
            <input
              type="text"
              value={bg.color}
              maxLength={7}
              onChange={(e) => {
                const v = e.target.value;
                if (/^#[0-9a-fA-F]{0,6}$/.test(v)) onChangeBackground({ color: v });
              }}
              className="h-8 flex-1 rounded-sm border border-line-strong bg-paper px-2 font-mono text-caption text-ink focus:border-ink focus:outline-none"
            />
          </div>
        </section>
      ) : null}

      {/* ---- Gradient ---- */}
      {bg.kind === 'gradient' ? (
        <section className="border-t border-line pt-5">
          <p className="label-sm mb-2 text-ink-3">{t('background.gradientPresets')}</p>
          <div className="grid grid-cols-3 gap-1.5">
            {BG_GRADIENT_PRESETS.map((preset) => {
              const active =
                bg.gradientFrom === preset.from && bg.gradientTo === preset.to;
              return (
                <button
                  key={preset.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onChangeBackground({
                      gradientFrom: preset.from,
                      gradientTo: preset.to,
                      gradientAngle: preset.angle,
                    })
                  }
                  className={[
                    'h-10 rounded-sm border transition-all',
                    active ? 'border-accent ring-1 ring-accent/30' : 'border-line',
                  ].join(' ')}
                  style={{
                    background: `linear-gradient(${preset.angle}deg, ${preset.from}, ${preset.to})`,
                  }}
                  aria-label={preset.label}
                />
              );
            })}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <p className="label-sm mb-1 text-ink-3">{t('background.gradientFrom')}</p>
              <input
                type="color"
                value={bg.gradientFrom}
                onChange={(e) => onChangeBackground({ gradientFrom: e.target.value })}
                className="h-8 w-full cursor-pointer rounded border border-line"
              />
            </div>
            <div>
              <p className="label-sm mb-1 text-ink-3">{t('background.gradientTo')}</p>
              <input
                type="color"
                value={bg.gradientTo}
                onChange={(e) => onChangeBackground({ gradientTo: e.target.value })}
                className="h-8 w-full cursor-pointer rounded border border-line"
              />
            </div>
          </div>
          <div className="mt-3">
            <Slider
              label={t('background.gradientAngle')}
              min={0}
              max={360}
              step={5}
              value={bg.gradientAngle ?? 135}
              onChange={(v) => onChangeBackground({ gradientAngle: v })}
              format={(v) => `${Math.round(v)}°`}
            />
          </div>
        </section>
      ) : null}

      {/* ---- Ảnh nền ---- */}
      {bg.kind === 'image' ? (
        <section className="border-t border-line pt-5">
          <p className="label-sm mb-2 text-ink-3">{t('background.imageBg')}</p>
          <button
            type="button"
            onClick={() => bgFileRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-sm border border-dashed border-line-strong py-4 text-caption text-ink-3 transition-colors hover:border-ink hover:text-ink"
          >
            <Icon name="upload" size={14} />
            {bg.photoId
              ? t('background.changeBgPhoto')
              : t('background.uploadBgPhoto')}
          </button>
          <input
            ref={bgFileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void (async () => {
                  const photoId = await onAddBgPhoto(file);
                  if (photoId) {
                    onChangeBackground({ kind: 'image', photoId });
                  }
                })();
              }
              e.target.value = '';
            }}
          />
          {bg.photoId ? (
            <div className="mt-3 space-y-3">
              <Segmented
                label={t('background.bgFit')}
                size="sm"
                tone="light"
                value={bg.fit ?? 'cover'}
                onChange={(v) => onChangeBackground({ fit: v as 'cover' | 'contain' })}
                options={[
                  { value: 'cover', label: t('background.bgFitCover') },
                  { value: 'contain', label: t('background.bgFitContain') },
                ]}
              />
              <Slider
                label={t('background.bgBlur')}
                min={0}
                max={40}
                step={1}
                value={bg.blur ?? 0}
                onChange={(v) => onChangeBackground({ blur: v })}
                format={(v) => `${Math.round(v)} px`}
              />
              <Slider
                label={t('background.bgDim')}
                min={0}
                max={0.9}
                step={0.05}
                value={bg.dim ?? 0}
                onChange={(v) => onChangeBackground({ dim: v })}
                format={(v) => `${Math.round(v * 100)}%`}
              />
            </div>
          ) : null}
        </section>
      ) : null}

      {/* ---- Viền tác phẩm ---- */}
      <section className="border-t border-line pt-5">
        <div className="mb-3 flex items-center justify-between">
          <p className="label-sm text-ink-3">{t('background.frame')}</p>
          <button
            type="button"
            onClick={() => onChangeFrame({ enabled: !frame.enabled })}
            aria-pressed={frame.enabled}
            className={[
              'h-7 rounded-full px-3 text-label font-medium transition-colors',
              frame.enabled
                ? 'bg-ink text-paper'
                : 'border border-line-strong text-ink-2 hover:border-ink hover:text-ink',
            ].join(' ')}
          >
            {frame.enabled ? t('common.on') : t('common.off')}
          </button>
        </div>

        {frame.enabled ? (
          <div className="space-y-3">
            <div>
              <p className="label-sm mb-1.5 text-ink-3">{t('background.frameColor')}</p>
              <div className="flex flex-wrap gap-1.5">
                {FRAME_COLOR_PRESETS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => onChangeFrame({ color })}
                    aria-pressed={frame.color === color}
                    aria-label={color}
                    className={[
                      'h-6 w-6 rounded-full border-2 transition-transform hover:scale-110',
                      frame.color === color
                        ? 'border-accent scale-110 ring-2 ring-accent/25'
                        : 'border-line-strong',
                    ].join(' ')}
                    style={{ background: color }}
                  />
                ))}
                <input
                  type="color"
                  value={frame.color}
                  onChange={(e) => onChangeFrame({ color: e.target.value })}
                  className="h-6 w-6 cursor-pointer rounded-full border border-line"
                  aria-label={t('background.customColor')}
                />
              </div>
            </div>
            <Slider
              label={t('background.frameWidth')}
              min={1}
              max={80}
              step={1}
              value={frame.width}
              onChange={(v) => onChangeFrame({ width: v })}
              format={(v) => `${Math.round(v)} px`}
            />
            <Slider
              label={t('background.frameRadius')}
              min={0}
              max={120}
              step={1}
              value={frame.radius}
              onChange={(v) => onChangeFrame({ radius: v })}
              format={(v) => `${Math.round(v)} px`}
            />
            <Slider
              label={t('background.frameInset')}
              min={0}
              max={80}
              step={1}
              value={frame.inset}
              onChange={(v) => onChangeFrame({ inset: v })}
              format={(v) => `${Math.round(v)} px`}
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}

function KindIcon({ kind }: { kind: BackgroundSpec['kind'] }) {
  switch (kind) {
    case 'template':
      return <Icon name="frame" size={15} />;
    case 'solid':
      return <Icon name="dot" size={15} />;
    case 'gradient':
      return <Icon name="sliders" size={15} />;
    case 'image':
      return <Icon name="image" size={15} />;
    case 'transparent':
      return <Icon name="grid" size={15} />;
    default:
      return null;
  }
}
