/**
 * StudioCanvas — canvas tương tác trong Studio.
 *
 * Hiển thị bố cục và xử lý tương tác chuột/chạm cho:
 *   - Khung slot: kéo để dịch chuyển ảnh bên trong
 *   - Overlay (text/sticker): kéo để di chuyển
 *   - PhotoLayer: kéo để di chuyển, kéo handle góc để resize
 *
 * Không có logic render — việc đó thuộc CanvasStage → paintDocument.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { FilterCache } from '../../core/render/filterCache';
import type { Template } from '../../core/templates/types';
import type { PhotoId, PhotoTransform, SnaporaDocument } from '../../core/types';
import { CanvasStage } from '../../ui/CanvasStage';
import { overlayBounds } from './overlayBounds';

interface StudioCanvasProps {
  doc: SnaporaDocument;
  template: Template;
  photos: ReadonlyMap<PhotoId, CanvasImageSource>;
  filterCache: FilterCache;
  selectedSlot: number | null;
  selectedOverlayId: string | null;
  selectedPhotoLayerId: string | null;
  onSelectSlot: (index: number | null) => void;
  onSelectOverlay: (id: string | null) => void;
  onSelectPhotoLayer: (id: string | null) => void;
  onTransformSlot: (index: number, patch: Partial<PhotoTransform>) => void;
  onMoveOverlay: (id: string, x: number, y: number) => void;
  onMovePhotoLayer: (id: string, x: number, y: number) => void;
  onResizePhotoLayer: (id: string, x: number, y: number, w: number, h: number) => void;
}

type DragKind = 'slot' | 'overlay' | 'photoLayer' | 'photoLayerResize';

type ResizeHandle = 'nw' | 'ne' | 'sw' | 'se';

interface DragState {
  kind: DragKind;
  index?: number;
  id?: string;
  startX: number;
  startY: number;
  originOffsetX: number;
  originOffsetY: number;
  originX: number;
  originY: number;
  originW: number;
  originH: number;
  slotWidth: number;
  slotHeight: number;
  resizeHandle?: ResizeHandle;
}

export function StudioCanvas({
  doc,
  template,
  photos,
  filterCache,
  selectedSlot,
  selectedOverlayId,
  selectedPhotoLayerId,
  onSelectSlot,
  onSelectOverlay,
  onSelectPhotoLayer,
  onTransformSlot,
  onMoveOverlay,
  onMovePhotoLayer,
  onResizePhotoLayer,
}: StudioCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const node = wrapperRef.current;
    if (!node) return;
    const update = () => setScale(node.clientWidth / template.width || 1);
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [template.width]);

  // ---- Slot drag ----

  const beginSlotDrag = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>, index: number, w: number, h: number) => {
      const slot = doc.slots[index];
      if (!slot?.photoId) return;
      onSelectSlot(index);
      onSelectOverlay(null);
      onSelectPhotoLayer(null);
      dragRef.current = {
        kind: 'slot',
        index,
        startX: event.clientX,
        startY: event.clientY,
        originOffsetX: slot.transform.offsetX,
        originOffsetY: slot.transform.offsetY,
        originX: 0,
        originY: 0,
        originW: w,
        originH: h,
        slotWidth: w,
        slotHeight: h,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [doc.slots, onSelectOverlay, onSelectPhotoLayer, onSelectSlot],
  );

  // ---- Overlay drag ----

  const beginOverlayDrag = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>, id: string) => {
      const overlay = doc.overlays.find((item) => item.id === id);
      if (!overlay) return;
      onSelectOverlay(id);
      onSelectSlot(null);
      onSelectPhotoLayer(null);
      dragRef.current = {
        kind: 'overlay',
        id,
        startX: event.clientX,
        startY: event.clientY,
        originOffsetX: 0,
        originOffsetY: 0,
        originX: overlay.x,
        originY: overlay.y,
        originW: 0,
        originH: 0,
        slotWidth: 0,
        slotHeight: 0,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [doc.overlays, onSelectOverlay, onSelectPhotoLayer, onSelectSlot],
  );

  // ---- PhotoLayer drag ----

  const beginPhotoLayerDrag = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>, id: string) => {
      const layer = doc.photoLayers.find((l) => l.id === id);
      if (!layer) return;
      onSelectPhotoLayer(id);
      onSelectSlot(null);
      onSelectOverlay(null);
      dragRef.current = {
        kind: 'photoLayer',
        id,
        startX: event.clientX,
        startY: event.clientY,
        originOffsetX: 0,
        originOffsetY: 0,
        originX: layer.x,
        originY: layer.y,
        originW: layer.w,
        originH: layer.h,
        slotWidth: 0,
        slotHeight: 0,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [doc.photoLayers, onSelectOverlay, onSelectPhotoLayer, onSelectSlot],
  );

  // ---- PhotoLayer resize ----

  const beginPhotoLayerResize = useCallback(
    (
      event: ReactPointerEvent<HTMLButtonElement>,
      id: string,
      handle: ResizeHandle,
    ) => {
      event.stopPropagation();
      const layer = doc.photoLayers.find((l) => l.id === id);
      if (!layer) return;
      dragRef.current = {
        kind: 'photoLayerResize',
        id,
        resizeHandle: handle,
        startX: event.clientX,
        startY: event.clientY,
        originOffsetX: 0,
        originOffsetY: 0,
        originX: layer.x,
        originY: layer.y,
        originW: layer.w,
        originH: layer.h,
        slotWidth: 0,
        slotHeight: 0,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [doc.photoLayers],
  );

  // ---- Pointer move ----

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const drag = dragRef.current;
      if (!drag || scale <= 0) return;

      const dx = (event.clientX - drag.startX) / scale;
      const dy = (event.clientY - drag.startY) / scale;

      if (drag.kind === 'slot' && drag.index !== undefined) {
        onTransformSlot(drag.index, {
          offsetX: clampUnit(drag.originOffsetX + dx / (drag.slotWidth || 1)),
          offsetY: clampUnit(drag.originOffsetY + dy / (drag.slotHeight || 1)),
        });
      } else if (drag.kind === 'overlay' && drag.id) {
        onMoveOverlay(
          drag.id,
          Math.round(drag.originX + dx),
          Math.round(drag.originY + dy),
        );
      } else if (drag.kind === 'photoLayer' && drag.id) {
        onMovePhotoLayer(
          drag.id,
          Math.round(drag.originX + dx),
          Math.round(drag.originY + dy),
        );
      } else if (drag.kind === 'photoLayerResize' && drag.id && drag.resizeHandle) {
        const handle = drag.resizeHandle;
        const MIN = 40;
        let { originX: nx, originY: ny, originW: nw, originH: nh } = drag;

        if (handle === 'se') {
          nw = Math.max(MIN, drag.originW + dx);
          nh = Math.max(MIN, drag.originH + dy);
        } else if (handle === 'sw') {
          const dw = Math.min(drag.originW - MIN, -dx);
          nw = drag.originW - dw;
          nx = drag.originX + dw;
          nh = Math.max(MIN, drag.originH + dy);
        } else if (handle === 'ne') {
          nw = Math.max(MIN, drag.originW + dx);
          const dh = Math.min(drag.originH - MIN, -dy);
          nh = drag.originH - dh;
          ny = drag.originY + dh;
        } else if (handle === 'nw') {
          const dw = Math.min(drag.originW - MIN, -dx);
          nw = drag.originW - dw;
          nx = drag.originX + dw;
          const dh = Math.min(drag.originH - MIN, -dy);
          nh = drag.originH - dh;
          ny = drag.originY + dh;
        }

        onResizePhotoLayer(
          drag.id,
          Math.round(nx),
          Math.round(ny),
          Math.round(nw),
          Math.round(nh),
        );
      }
    },
    [onMoveOverlay, onMovePhotoLayer, onResizePhotoLayer, onTransformSlot, scale],
  );

  const endDrag = useCallback(() => {
    dragRef.current = null;
  }, []);

  return (
    <div
      ref={wrapperRef}
      className="relative mx-auto w-full select-none"
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <CanvasStage
        doc={doc}
        template={template}
        photos={photos}
        filterCache={filterCache}
        showEmptySlots
      />

      {/* ---- Vùng bấm cho slot ---- */}
      <div className="absolute inset-0">
        {template.layers.map((layer) => {
          if (layer.kind !== 'slot') return null;
          const selected = selectedSlot === layer.index;
          return (
            <button
              key={`slot-${layer.index}`}
              type="button"
              aria-label={`Select frame ${layer.index + 1}`}
              aria-pressed={selected}
              onPointerDown={(event) => beginSlotDrag(event, layer.index, layer.w, layer.h)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelectSlot(layer.index);
                  onSelectOverlay(null);
                  onSelectPhotoLayer(null);
                }
              }}
              className="absolute cursor-move focus-visible:outline-offset-[-3px]"
              style={{
                left: `${(layer.x / template.width) * 100}%`,
                top: `${(layer.y / template.height) * 100}%`,
                width: `${(layer.w / template.width) * 100}%`,
                height: `${(layer.h / template.height) * 100}%`,
                outline: selected ? '2px solid var(--color-accent)' : 'none',
                outlineOffset: selected ? '-2px' : '0',
                borderRadius: layer.radius ? `${layer.radius * scale}px` : undefined,
              }}
            />
          );
        })}
      </div>

      {/* ---- PhotoLayer handles ---- */}
      <div className="pointer-events-none absolute inset-0">
        {doc.photoLayers.map((layer) => {
          const selected = selectedPhotoLayerId === layer.id;
          return (
            <button
              key={layer.id}
              type="button"
              aria-label={layer.label || 'Photo layer'}
              aria-pressed={selected}
              onPointerDown={(event) => beginPhotoLayerDrag(event, layer.id)}
              className="pointer-events-auto absolute cursor-move"
              style={{
                left: `${(layer.x / template.width) * 100}%`,
                top: `${(layer.y / template.height) * 100}%`,
                width: `${(layer.w / template.width) * 100}%`,
                height: `${(layer.h / template.height) * 100}%`,
                transform: `rotate(${layer.rotation}deg)`,
                outline: selected ? '1.5px solid var(--color-accent)' : 'none',
                outlineOffset: selected ? '1px' : '0',
              }}
            >
              {/* Resize handles chỉ hiện khi đang chọn */}
              {selected
                ? (['nw', 'ne', 'sw', 'se'] as ResizeHandle[]).map((handle) => (
                    <button
                      key={handle}
                      type="button"
                      aria-label={`Resize ${handle}`}
                      onPointerDown={(event) =>
                        beginPhotoLayerResize(event, layer.id, handle)
                      }
                      className="pointer-events-auto absolute h-[10px] w-[10px] rounded-full border-2 border-accent bg-paper shadow-print"
                      style={{
                        top: handle.includes('n') ? -5 : undefined,
                        bottom: handle.includes('s') ? -5 : undefined,
                        left: handle.includes('w') ? -5 : undefined,
                        right: handle.includes('e') ? -5 : undefined,
                        cursor: `${handle}-resize`,
                      }}
                    />
                  ))
                : null}
            </button>
          );
        })}
      </div>

      {/* ---- Overlay handles ---- */}
      <div className="pointer-events-none absolute inset-0">
        {doc.overlays.map((overlay) => {
          const bounds = overlayBounds(overlay);
          const selected = selectedOverlayId === overlay.id;
          const left = overlay.x - bounds.width / 2;
          const top = overlay.y - bounds.height / 2;
          return (
            <button
              key={overlay.id}
              type="button"
              aria-label={
                overlay.kind === 'text' ? `Text: ${overlay.text}` : 'Sticker'
              }
              onPointerDown={(event) => beginOverlayDrag(event, overlay.id)}
              className="pointer-events-auto absolute cursor-move"
              style={{
                left: `${(left / template.width) * 100}%`,
                top: `${(top / template.height) * 100}%`,
                width: `${(bounds.width / template.width) * 100}%`,
                height: `${(bounds.height / template.height) * 100}%`,
                transform: `rotate(${overlay.rotation}deg)`,
                outline: selected ? '1px dashed var(--color-accent)' : 'none',
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function clampUnit(value: number): number {
  return value < -1 ? -1 : value > 1 ? 1 : value;
}
