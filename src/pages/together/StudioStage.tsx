import { useEffect, useMemo, useRef, useState } from 'react';
import { SEAT_MAX_SCALE, SEAT_MIN_SCALE } from '../../../shared/protocol.ts';
import type { SeatAdjust } from '../../../shared/protocol.ts';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { StudioPreview } from '../../core/together/preview';
import type { PreviewPerson, PreviewReport } from '../../core/together/preview';
import type { TogetherSnapshot } from '../../core/together/room';
import type { FramingClass } from '../../core/together/framing';
import type { FramingBlocker } from '../../core/together/arrange';
import { Icon } from '../../ui/icons';

interface StudioStageProps {
  snapshot: TogetherSnapshot;
  onSeat: (targetId: string, seat: SeatAdjust | null) => void;
  /** Bố cục hiện tại — chủ phòng dùng để biết có được phép bấm chụp không. */
  onReport: (report: PreviewReport | null) => void;
}

/** Nhãn cho từng mức khung — người dùng cần biết ảnh sẽ ra kiểu gì. */
const FRAME_LABEL: Record<FramingClass, MessageKey> = {
  full: 'together.frameFull',
  half: 'together.frameHalf',
  bust: 'together.frameBust',
  closeup: 'together.frameCloseup',
};

/** Lời khuyên cho từng lý do chặn — phải nói **làm gì**, không chỉ nói **sai gì**. */
const BLOCK_HINT: Record<FramingBlocker, MessageKey> = {
  headCut: 'together.blockedHeadCut',
  tooFar: 'together.blockedTooFar',
  lowResolution: 'together.blockedLowResolution',
  tooTight: 'together.blockedTooTight',
};

/** Thanh trượt dùng chung cho vị trí và cỡ — cùng một dáng, cùng một cách đọc. */
function SeatSlider({
  label,
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center gap-3">
      <span className="label-sm w-16 shrink-0 text-night-ink-3">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        disabled={disabled}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

/**
 * Khung ngắm của studio ảo, kèm điều khiển chỗ đứng.
 *
 * Đây là chỗ trả lời câu hỏi "tấm ảnh sẽ ra thế nào" **trước** khi bấm chụp:
 * cùng bối cảnh, cùng bố cục, cùng cách tách nền như tấm ảnh cuối. Người dùng
 * thấy mình đứng đâu và sửa được ngay tại đó.
 *
 * Khung ngắm cũng là nơi **chặn** những tấm ảnh không thể đúng: nếu ai đó bị
 * cắt mất đỉnh đầu hoặc ở quá xa, không có phép ghép nào cứu được — và im lặng
 * ghép ra một tấm ảnh sai còn tệ hơn là mời họ căn chỉnh lại.
 */
export function StudioStage({ snapshot, onSeat, onReport }: StudioStageProps) {
  const { t, tp } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewRef = useRef<StudioPreview | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [report, setReport] = useState<PreviewReport | null>(null);

  const selfSeat = snapshot.seats.find((seat) => seat.self) ?? null;
  const activeId = selectedId ?? selfSeat?.id ?? snapshot.seats[0]?.id ?? null;
  const active = snapshot.seats.find((seat) => seat.id === activeId) ?? null;
  // Chủ phòng sắp được chỗ của mọi người; người khác chỉ sửa được chỗ của mình.
  const editable = Boolean(active && (active.self || snapshot.host));

  const people = useMemo<PreviewPerson[]>(() => {
    const streams = new Map(snapshot.peers.map((peer) => [peer.id, peer.stream]));
    return snapshot.seats.map((seat) => ({
      id: seat.id,
      x: seat.x,
      scale: seat.scale,
      auto: seat.auto,
      stream: streams.get(seat.id) ?? null,
    }));
  }, [snapshot.seats, snapshot.peers]);

  useEffect(() => {
    const preview = new StudioPreview();
    preview.onReport = (next) => {
      setReport(next);
      onReport(next);
    };
    previewRef.current = preview;
    preview.mount(canvasRef.current);
    return () => {
      preview.dispose();
      previewRef.current = null;
      onReport(null);
    };
    // `onReport` là hàm ổn định từ RoomView; đưa vào deps sẽ dựng lại khung ngắm
    // mỗi lần cha vẽ lại, và mỗi lần như vậy là một lượt tải lại mô hình.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    previewRef.current?.update(people, snapshot.sceneId, snapshot.harmonize / 100);
  }, [people, snapshot.sceneId, snapshot.harmonize]);

  // Người được chọn rời phòng: quay về chỗ của mình thay vì trỏ vào hư không.
  useEffect(() => {
    if (selectedId && !snapshot.seats.some((seat) => seat.id === selectedId)) setSelectedId(null);
  }, [selectedId, snapshot.seats]);

  const commit = (patch: Partial<SeatAdjust>): void => {
    if (!active) return;
    onSeat(active.id, { x: active.x, scale: active.scale, ...patch });
  };

  // Chỗ đứng thật do bộ xếp tính; thanh trượt phải hiển thị đúng số đó, nếu
  // không người dùng kéo một chỗ và thấy người nhảy sang chỗ khác.
  const autoX = (id: string): number | null => {
    const found = report?.positions.find((entry) => entry.id === id);
    return found ? found.x : null;
  };
  const shownX = active ? (active.auto ? (autoX(active.id) ?? active.x) : active.x) : 0;

  const blocked = report?.blocked ?? [];
  const nameOf = (id: string): string => {
    const seat = snapshot.seats.find((entry) => entry.id === id);
    if (!seat) return '';
    return seat.self ? t('together.you') : seat.name;
  };

  return (
    <div className="overflow-hidden rounded-md border border-line-night bg-night-2">
      <div className="flex items-center justify-between gap-3 border-b border-line-night px-3.5 py-2.5">
        <p className="label-sm text-night-ink-3">{t('together.stage')}</p>
        <div className="flex items-baseline gap-2.5">
          {/* Người không phải chủ phòng không có thanh trượt, nhưng phải biết ảnh
              đang được phối sáng ở mức nào — nếu không, họ chỉ thấy ảnh "tự
              nhiên khác đi" mà không rõ vì sao. */}
          {!snapshot.host && snapshot.mode === 'studio' ? (
            <p className="font-mono text-micro uppercase tracking-[0.12em] text-night-ink-3">
              {t('together.harmonizeValue', { value: snapshot.harmonize })}
            </p>
          ) : null}
          {report ? (
            <p className="font-mono text-micro uppercase tracking-[0.12em] text-night-ink-3">
              {t('together.framingAuto', { frame: t(FRAME_LABEL[report.framing]) })}
            </p>
          ) : null}
          <p className="font-mono text-micro uppercase tracking-[0.14em] text-night-ink-3">
            {tp('unit.people', snapshot.seats.length)}
          </p>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        role="img"
        aria-label={t('together.stageAria', { count: snapshot.seats.length })}
        className="block h-auto w-full bg-night-deep"
      />

      <div className="border-t border-line-night px-3.5 py-3">
        {blocked.length > 0 ? (
          <div
            role="alert"
            className="mb-2.5 rounded-sm border border-accent-lift/50 bg-accent-lift/12 px-2.5 py-2"
          >
            <p className="text-label font-medium leading-snug text-night-ink">
              {t('together.blockedTitle')}
            </p>
            <ul className="mt-1 flex flex-col gap-0.5">
              {blocked.map((entry) => (
                <li key={`${entry.id}:${entry.reason}`} className="text-label leading-snug text-night-ink-2">
                  {t(BLOCK_HINT[entry.reason], { names: nameOf(entry.id) })}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="text-label leading-snug text-night-ink-3">{t('together.stageHint')}</p>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {snapshot.seats.map((seat) => {
            const isActive = seat.id === activeId;
            return (
              <button
                key={seat.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setSelectedId(seat.id)}
                className={[
                  'rounded-full border px-2.5 py-1 text-label font-medium transition-colors',
                  isActive
                    ? 'border-paper bg-paper text-ink'
                    : 'border-line-night text-night-ink-3 hover:border-line-night-strong hover:text-night-ink',
                ].join(' ')}
              >
                {seat.self ? t('together.you') : seat.name}
                {seat.adjusted ? <span aria-hidden="true"> ·</span> : null}
              </button>
            );
          })}
        </div>

        {active ? (
          <div className="mt-3 flex flex-col gap-2">
            <SeatSlider
              label={t('together.seatPosition')}
              value={Math.round(shownX * 100)}
              min={8}
              max={92}
              disabled={!editable}
              onChange={(value) => commit({ x: value / 100 })}
            />
            <SeatSlider
              label={t('together.seatSize')}
              value={Math.round(active.scale * 100)}
              min={Math.round(SEAT_MIN_SCALE * 100)}
              max={Math.round(SEAT_MAX_SCALE * 100)}
              disabled={!editable}
              onChange={(value) => commit({ scale: value / 100 })}
            />
            <div className="flex items-center justify-between gap-3">
              <p className="text-label leading-snug text-night-ink-3">
                {editable ? t('together.seatHint') : t('together.seatLocked')}
              </p>
              <button
                type="button"
                disabled={!editable || !active.adjusted}
                onClick={() => onSeat(active.id, null)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line-night px-2.5 py-1 text-label font-medium text-night-ink-3 transition-colors hover:border-night-ink hover:text-night-ink disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Icon name="undo" size={11} />
                {t('together.seatReset')}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
