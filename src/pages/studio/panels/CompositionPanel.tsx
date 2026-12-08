/**
 * CompositionPanel — tab "Ghép ảnh" trong Studio.
 *
 * Quản lý photoLayers: danh sách ảnh tự do, chọn, chỉnh sửa vị trí/kích thước/
 * hình dạng/hiệu ứng, sắp xếp thứ tự lớp, thêm ảnh mới.
 */

import { useRef } from 'react';
import type { PhotoLayer, PhotoShape, SnaporaDocument } from '../../../core/types';
import { useT } from '../../../i18n';
import { Slider, Segmented } from '../../../ui/controls';
import { Icon } from '../../../ui/icons';

const SHAPES: { value: PhotoShape; label: string }[] = [
  { value: 'rect', label: 'Vuông' },
  { value: 'rounded', label: 'Bo góc' },
  { value: 'circle', label: 'Tròn' },
  { value: 'arch', label: 'Vòm' },
  { value: 'oval', label: 'Bầu dục' },
  { value: 'cutout', label: 'Cutout' },
];

const BORDER_COLORS = [
  '#FDFCF7', '#FFFFFF', '#F2D3D6', '#E8E0F2',
  '#111111', '#342C28', '#A85255', '#DFE9D7',
];

interface CompositionPanelProps {
  doc: SnaporaDocument;
  selectedPhotoLayerId: string | null;
  onSelectPhotoLayer: (id: string | null) => void;
  onUpdatePhotoLayer: (id: string, patch: Partial<PhotoLayer>) => void;
  onRemovePhotoLayer: (id: string) => void;
  onDuplicatePhotoLayer: (id: string) => void;
  onMoveLayer: (id: string, delta: number) => void;
  onAddPhoto: (file: File) => void;
}

export function CompositionPanel({
  doc,
  selectedPhotoLayerId,
  onSelectPhotoLayer,
  onUpdatePhotoLayer,
  onRemovePhotoLayer,
  onDuplicatePhotoLayer,
  onMoveLayer,
  onAddPhoto,
}: CompositionPanelProps) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const selected = doc.photoLayers.find((l) => l.id === selectedPhotoLayerId) ?? null;

  return (
    <div className="space-y-6">
      {/* ---- Nút thêm ảnh ---- */}
      <section>
        <p className="label-sm mb-2 text-ink-3">{t('composition.addPhoto')}</p>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex w-full items-center justify-center gap-2 rounded-sm border border-dashed border-line-strong py-3 text-caption text-ink-3 transition-colors hover:border-ink hover:text-ink"
        >
          <Icon name="upload" size={14} />
          {t('composition.uploadToCompose')}
        </button>
        <p className="mt-1.5 text-caption leading-relaxed text-ink-3">
          {t('composition.uploadHint')}
        </p>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            for (const file of files) onAddPhoto(file);
            e.target.value = '';
          }}
        />
      </section>

      {/* ---- Danh sách lớp ảnh ---- */}
      {doc.photoLayers.length > 0 ? (
        <section className="border-t border-line pt-5">
          <p className="label-sm mb-2 text-ink-3">
            {t('composition.layers', { count: doc.photoLayers.length })}
          </p>
          <ul className="space-y-1">
            {[...doc.photoLayers].reverse().map((layer, reversedIdx) => {
              const idx = doc.photoLayers.length - 1 - reversedIdx;
              const active = layer.id === selectedPhotoLayerId;
              return (
                <li key={layer.id}>
                  <div
                    className={[
                      'flex items-center gap-1 rounded-sm border transition-colors',
                      active
                        ? 'border-accent bg-accent-soft/50'
                        : 'border-transparent hover:bg-paper',
                    ].join(' ')}
                  >
                    {/* Nút chọn / nhãn */}
                    <button
                      type="button"
                      onClick={() => onSelectPhotoLayer(active ? null : layer.id)}
                      aria-pressed={active}
                      className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left"
                    >
                      <Icon name="image" size={13} className="shrink-0 text-ink-3" />
                      <span className="truncate text-caption text-ink">
                        {layer.label || t('composition.photoFallback', { n: String(idx + 1) })}
                      </span>
                    </button>

                    {/* Lên / xuống */}
                    <button
                      type="button"
                      onClick={() => onMoveLayer(layer.id, 1)}
                      aria-label={t('composition.moveUp')}
                      className="p-1.5 text-ink-3 transition-colors hover:text-ink"
                    >
                      <Icon name="chevron-up" size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onMoveLayer(layer.id, -1)}
                      aria-label={t('composition.moveDown')}
                      className="p-1.5 text-ink-3 transition-colors hover:text-ink"
                    >
                      <Icon name="chevron-down" size={12} />
                    </button>

                    {/* Nhân bản */}
                    <button
                      type="button"
                      onClick={() => onDuplicatePhotoLayer(layer.id)}
                      aria-label={t('composition.duplicate')}
                      className="p-1.5 text-ink-3 transition-colors hover:text-ink"
                    >
                      <Icon name="layers" size={13} />
                    </button>

                    {/* Xóa */}
                    <button
                      type="button"
                      onClick={() => onRemovePhotoLayer(layer.id)}
                      aria-label={t('composition.remove')}
                      className="p-1.5 text-ink-3 transition-colors hover:text-accent"
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {/* ---- Chỉnh sửa lớp đang chọn ---- */}
      {selected ? (
        <section className="border-t border-line pt-5">
          <p className="label-sm mb-3 text-ink-3">{t('composition.editLayer')}</p>
          <LayerEditor
            layer={selected}
            onUpdate={(patch) => onUpdatePhotoLayer(selected.id, patch)}
          />
        </section>
      ) : null}

      {doc.photoLayers.length === 0 ? (
        <p className="text-caption leading-relaxed text-ink-3">{t('composition.empty')}</p>
      ) : null}
    </div>
  );
}

function LayerEditor({
  layer,
  onUpdate,
}: {
  layer: PhotoLayer;
  onUpdate: (patch: Partial<PhotoLayer>) => void;
}) {
  const t = useT();

  return (
    <div className="space-y-4">
      {/* Nhãn */}
      <div>
        <label className="label-sm mb-1 block text-ink-3">{t('composition.label')}</label>
        <input
          type="text"
          value={layer.label}
          maxLength={40}
          onChange={(e) => onUpdate({ label: e.target.value })}
          className="h-9 w-full rounded-sm border border-line-strong bg-paper px-2 text-sm text-ink focus:border-ink focus:outline-none"
        />
      </div>

      {/* Hình dạng */}
      <div>
        <p className="label-sm mb-1.5 text-ink-3">{t('composition.shape')}</p>
        <div className="grid grid-cols-3 gap-1.5">
          {SHAPES.map((s) => (
            <button
              key={s.value}
              type="button"
              onClick={() => onUpdate({ shape: s.value })}
              aria-pressed={layer.shape === s.value}
              className={[
                'rounded-sm border py-1.5 text-label transition-colors',
                layer.shape === s.value
                  ? 'border-accent bg-accent-soft text-accent-hover'
                  : 'border-line text-ink-3 hover:border-line-strong hover:text-ink-2',
              ].join(' ')}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bo góc — chỉ hiện khi hình là rounded/rect */}
      {(layer.shape === 'rounded' || layer.shape === 'rect') ? (
        <Slider
          label={t('composition.radius')}
          min={0}
          max={200}
          step={2}
          value={layer.radius}
          onChange={(v) => onUpdate({ radius: v })}
          format={(v) => `${Math.round(v)} px`}
        />
      ) : null}

      {/* Kích thước và vị trí */}
      <div className="grid grid-cols-2 gap-3">
        <Slider
          label={t('composition.width')}
          min={40}
          max={1200}
          step={4}
          value={layer.w}
          onChange={(v) => {
            const ratio = layer.h / (layer.w || 1);
            onUpdate({ w: v, h: Math.round(v * ratio) });
          }}
          format={(v) => `${Math.round(v)} px`}
        />
        <Slider
          label={t('composition.height')}
          min={40}
          max={1200}
          step={4}
          value={layer.h}
          onChange={(v) => onUpdate({ h: v })}
          format={(v) => `${Math.round(v)} px`}
        />
      </div>

      {/* Xoay */}
      <Slider
        label={t('composition.rotation')}
        min={-180}
        max={180}
        step={1}
        value={layer.rotation}
        onChange={(v) => onUpdate({ rotation: v })}
        format={(v) => `${Math.round(v)}°`}
      />

      {/* Độ trong suốt */}
      <Slider
        label={t('composition.opacity')}
        min={0.05}
        max={1}
        step={0.01}
        value={layer.opacity}
        onChange={(v) => onUpdate({ opacity: v })}
        format={(v) => `${Math.round(v * 100)}%`}
      />

      {/* Bóng đổ */}
      <Slider
        label={t('composition.shadow')}
        min={0}
        max={1}
        step={0.05}
        value={layer.shadow}
        onChange={(v) => onUpdate({ shadow: v })}
        format={(v) => `${Math.round(v * 100)}%`}
      />

      {/* Viền */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="label-sm text-ink-3">{t('composition.border')}</p>
        </div>
        <Slider
          label={t('composition.borderWidth')}
          min={0}
          max={40}
          step={1}
          value={layer.border.width}
          onChange={(v) => onUpdate({ border: { ...layer.border, width: v } })}
          format={(v) => `${Math.round(v)} px`}
        />
        {layer.border.width > 0 ? (
          <div className="mt-2">
            <p className="label-sm mb-1.5 text-ink-3">{t('composition.borderColor')}</p>
            <div className="flex flex-wrap gap-1.5">
              {BORDER_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => onUpdate({ border: { ...layer.border, color } })}
                  aria-pressed={layer.border.color === color}
                  aria-label={color}
                  className={[
                    'h-6 w-6 rounded-full border-2 transition-transform hover:scale-110',
                    layer.border.color === color
                      ? 'border-accent scale-110 ring-2 ring-accent/25'
                      : 'border-line-strong',
                  ].join(' ')}
                  style={{ background: color }}
                />
              ))}
              <input
                type="color"
                value={layer.border.color}
                onChange={(e) => onUpdate({ border: { ...layer.border, color: e.target.value } })}
                className="h-6 w-6 cursor-pointer rounded-full border border-line"
              />
            </div>
          </div>
        ) : null}
      </div>

      {/* Fit mode */}
      <Segmented
        label={t('composition.fit')}
        size="sm"
        tone="light"
        value={layer.fit}
        onChange={(v) => onUpdate({ fit: v as 'cover' | 'contain' })}
        options={[
          { value: 'cover', label: t('composition.fitCover') },
          { value: 'contain', label: t('composition.fitContain') },
        ]}
      />

      {/* Điều chỉnh màu riêng lớp */}
      <section className="border-t border-line pt-4">
        <p className="label-sm mb-3 text-ink-3">{t('composition.gradeLayer')}</p>
        <div className="space-y-3">
          <Slider
            label={t('edit.brightness')}
            min={-1} max={1} step={0.01}
            value={layer.adjustment.brightness}
            onChange={(v) => onUpdate({ adjustment: { ...layer.adjustment, brightness: v } })}
            format={(v) => (v > 0 ? `+${Math.round(v * 100)}` : `${Math.round(v * 100)}`)}
          />
          <Slider
            label={t('edit.saturation')}
            min={-1} max={1} step={0.01}
            value={layer.adjustment.saturation}
            onChange={(v) => onUpdate({ adjustment: { ...layer.adjustment, saturation: v } })}
            format={(v) => (v > 0 ? `+${Math.round(v * 100)}` : `${Math.round(v * 100)}`)}
          />
          <Slider
            label={t('edit.temperature')}
            min={-1} max={1} step={0.01}
            value={layer.adjustment.temperature}
            onChange={(v) => onUpdate({ adjustment: { ...layer.adjustment, temperature: v } })}
            format={(v) => (v > 0 ? `+${Math.round(v * 100)}` : `${Math.round(v * 100)}`)}
          />
        </div>
      </section>
    </div>
  );
}
