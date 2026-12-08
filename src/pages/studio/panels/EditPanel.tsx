import type { PhotoAdjustment, PhotoTransform, SnaporaDocument } from '../../../core/types';
import { useT } from '../../../i18n';
import { Slider } from '../../../ui/controls';
import { Icon } from '../../../ui/icons';

interface EditPanelProps {
  doc: SnaporaDocument;
  selectedSlot: number | null;
  onSelectSlot: (index: number | null) => void;
  onTransform: (patch: Partial<PhotoTransform>) => void;
  onAdjust: (patch: Partial<PhotoAdjustment>) => void;
  onReset: () => void;
  onApplyAll: (adjustment: PhotoAdjustment) => void;
}

const percent = (value: number) => `${Math.round(value * 100)}`;
const signedPercent = (value: number) => (value > 0 ? `+${percent(value)}` : percent(value));

export function EditPanel({
  doc,
  selectedSlot,
  onSelectSlot,
  onTransform,
  onAdjust,
  onReset,
  onApplyAll,
}: EditPanelProps) {
  const t = useT();
  const slot = selectedSlot !== null ? doc.slots[selectedSlot] : undefined;
  const filled = doc.slots.filter((item) => item.photoId).length;

  return (
    <div className="space-y-6 text-ink">
      <div>
        <p className="label-sm mb-2 text-ink-3">{t('edit.frame')}</p>
        <div className="flex flex-wrap gap-1.5">
          {doc.slots.map((item, index) => {
            const selected = selectedSlot === index;
            const number = String(index + 1).padStart(2, '0');
            return (
              <button
                key={index}
                type="button"
                onClick={() => onSelectSlot(selected ? null : index)}
                aria-pressed={selected}
                aria-label={t('edit.frameLabel', { index: number })}
                className={[
                  'h-9 w-9 rounded-sm border transition-colors',
                  selected
                    ? 'border-accent bg-accent text-accent-ink'
                    : item.photoId
                      ? 'border-line-strong bg-paper text-ink-2 hover:border-ink'
                      : 'border-dashed border-line-strong text-ink-3 hover:border-ink-3',
                ].join(' ')}
              >
                <span aria-hidden="true" className="label-mono">
                  {number}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-caption leading-relaxed text-ink-3">
          {filled === 0 ? t('edit.noPhotos') : t('edit.selectHint')}
        </p>
      </div>

      {!slot ? (
        <div className="space-y-2.5 border-t border-line pt-4">
          <p className="label-sm text-ink-3">{t('edit.quickGuide')}</p>
          <ul className="space-y-2 text-caption leading-relaxed text-ink-2">
            <li>{t('edit.guide1')}</li>
            <li>{t('edit.guide2')}</li>
            <li>{t('edit.guide3')}</li>
            <li>{t('edit.guide4')}</li>
          </ul>
        </div>
      ) : null}

      {slot && slot.photoId ? (
        <>
          <section>
            <div className="mb-3 flex items-center justify-between">
              <p className="label-sm text-ink-3">{t('edit.reframe')}</p>
              <div className="flex gap-1">
                <IconButton
                  label={t('edit.flipX')}
                  icon="flip"
                  active={slot.transform.flipX}
                  onClick={() => onTransform({ flipX: !slot.transform.flipX })}
                />
                <IconButton
                  label={t('edit.flipY')}
                  icon="flip-y"
                  active={slot.transform.flipY}
                  onClick={() => onTransform({ flipY: !slot.transform.flipY })}
                />
              </div>
            </div>

            <div className="space-y-3">
              <Slider
                label={t('edit.zoom')}
                min={1}
                max={3}
                step={0.01}
                value={slot.transform.zoom}
                onChange={(value) => onTransform({ zoom: value })}
                format={(value) => `${value.toFixed(2)}×`}
              />
              <Slider
                label={t('edit.rotation')}
                min={-180}
                max={180}
                step={1}
                value={slot.transform.rotate}
                onChange={(value) => onTransform({ rotate: value })}
                format={(value) => `${Math.round(value)}°`}
              />
              <div className="grid grid-cols-2 gap-3">
                <Slider
                  label={t('edit.shiftX')}
                  min={-1}
                  max={1}
                  step={0.01}
                  value={slot.transform.offsetX}
                  onChange={(value) => onTransform({ offsetX: value })}
                  format={percent}
                />
                <Slider
                  label={t('edit.shiftY')}
                  min={-1}
                  max={1}
                  step={0.01}
                  value={slot.transform.offsetY}
                  onChange={(value) => onTransform({ offsetY: value })}
                  format={percent}
                />
              </div>
            </div>
          </section>

          <section className="border-t border-line pt-5">
            <p className="label-sm mb-3 text-ink-3">{t('edit.gradeFrame')}</p>
            <div className="space-y-3">
              <Slider
                label={t('edit.brightness')}
                min={-1}
                max={1}
                step={0.01}
                value={slot.adjustment.brightness}
                onChange={(value) => onAdjust({ brightness: value })}
                format={signedPercent}
              />
              <Slider
                label={t('edit.contrast')}
                min={-1}
                max={1}
                step={0.01}
                value={slot.adjustment.contrast}
                onChange={(value) => onAdjust({ contrast: value })}
                format={signedPercent}
              />
              <Slider
                label={t('edit.saturation')}
                min={-1}
                max={1}
                step={0.01}
                value={slot.adjustment.saturation}
                onChange={(value) => onAdjust({ saturation: value })}
                format={signedPercent}
              />
              <Slider
                label={t('edit.temperature')}
                min={-1}
                max={1}
                step={0.01}
                value={slot.adjustment.temperature}
                onChange={(value) => onAdjust({ temperature: value })}
                format={signedPercent}
              />
              <Slider
                label={t('edit.fade')}
                min={0}
                max={0.9}
                step={0.01}
                value={slot.adjustment.fade}
                onChange={(value) => onAdjust({ fade: value })}
                format={percent}
              />
              <Slider
                label={t('edit.grain')}
                min={0}
                max={1}
                step={0.01}
                value={slot.adjustment.grain}
                onChange={(value) => onAdjust({ grain: value })}
                format={percent}
              />
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onApplyAll(slot.adjustment)}
                className="h-8 rounded-full border border-line-strong px-3 text-label font-medium text-ink-2 transition-colors hover:border-ink hover:text-ink"
              >
                {t('edit.applyAll')}
              </button>
              <button
                type="button"
                onClick={onReset}
                className="h-8 rounded-full border border-line-strong px-3 text-label font-medium text-ink-2 transition-colors hover:border-accent hover:text-accent"
              >
                {t('edit.resetFrame')}
              </button>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}

function IconButton({
  label,
  icon,
  active,
  onClick,
}: {
  label: string;
  icon: 'flip' | 'flip-y';
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className={[
        'grid h-7 w-7 place-items-center rounded-full border transition-colors',
        active
          ? 'border-accent bg-accent-soft text-accent-hover'
          : 'border-line-strong text-ink-2 hover:border-ink hover:text-ink',
      ].join(' ')}
    >
      <Icon name={icon} size={13} />
    </button>
  );
}
