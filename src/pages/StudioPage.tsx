import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { setFilter } from '../core/document/operations';
import {
  addOverlay,
  addPhotoLayer,
  applyAdjustmentToAll,
  createStickerOverlay,
  createTextOverlay,
  duplicateOverlay,
  duplicatePhotoLayer,
  movePhotoLayer,
  removeOverlay,
  removePhotoLayer,
  resetSlot,
  setBackground,
  setCaption,
  setFrame,
  setSlotAdjustment,
  setSlotTransform,
  setTemplate,
  updateOverlay,
  updatePhotoLayer,
} from '../core/document/operations';
import { createPhotoLayer } from '../core/document/document';
import { filledSlotCount } from '../core/document/document';
import { renderToCanvas } from '../core/render/renderer';
import { FilterCache } from '../core/render/filterCache';
import { saveSession } from '../core/storage/repository';
import { isStorageQuotaError } from '../core/storage/db';
import { getTemplate } from '../core/templates';
import { countSlots } from '../core/templates/types';
import { templateName, useI18n, usePageMeta } from '../i18n';
import type { MessageKey } from '../i18n';
import type { PhotoAdjustment, PhotoTransform } from '../core/types';
import { useStudioDocument, useStudioStore } from '../state/StudioContext';
import { buttonStyles } from '../ui/Button';
import { FitStage } from '../ui/FitStage';
import { Icon } from '../ui/icons';
import { LanguageToggle } from '../ui/LanguageToggle';
import { useToast } from '../ui/Toast';
import { Wordmark } from '../ui/Wordmark';
import { EditPanel } from './studio/panels/EditPanel';
import { FilmPanel } from './studio/panels/FilmPanel';
import { FramesPanel } from './studio/panels/FramesPanel';
import { LayersPanel } from './studio/panels/LayersPanel';
import { MotionPanel } from './studio/panels/MotionPanel';
import { BackgroundPanel } from './studio/panels/BackgroundPanel';
import { CompositionPanel } from './studio/panels/CompositionPanel';
import { ExportDialog } from './studio/ExportDialog';
import { StudioCanvas } from './studio/StudioCanvas';

type Tab = 'frames' | 'film' | 'edit' | 'background' | 'composition' | 'layers' | 'motion';

const TABS: {
  value: Tab;
  labelKey: MessageKey;
  icon: 'frame' | 'film' | 'sliders' | 'image' | 'grid' | 'layers' | 'sparkle';
}[] = [
  { value: 'frames', labelKey: 'studio.tabFrames', icon: 'frame' },
  { value: 'film', labelKey: 'studio.tabFilm', icon: 'film' },
  { value: 'edit', labelKey: 'studio.tabEdit', icon: 'sliders' },
  { value: 'background', labelKey: 'studio.tabBackground', icon: 'image' },
  { value: 'composition', labelKey: 'studio.tabComposition', icon: 'grid' },
  { value: 'layers', labelKey: 'studio.tabLayers', icon: 'layers' },
  { value: 'motion', labelKey: 'studio.tabMotion', icon: 'sparkle' },
];

export function StudioPage() {
  const { t, locale } = useI18n();
  usePageMeta('studio.tabEdit', 'studio.emptyBody');
  const store = useStudioStore();
  const { doc, canUndo, canRedo, version } = useStudioDocument();
  const toast = useToast();

  const template = useMemo(() => getTemplate(doc.templateId), [doc.templateId]);
  const images = useMemo(() => store.images(), [store, version]);
  const cacheRef = useRef<FilterCache | null>(null);
  if (cacheRef.current === null) cacheRef.current = new FilterCache(18);
  const cache = cacheRef.current;

  const [tab, setTab] = useState<Tab>('edit');
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [selectedPhotoLayerId, setSelectedPhotoLayerId] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const hasPhotos = filledSlotCount(doc) > 0;
  const slotCount = countSlots(template);

  // Autosave: mọi thay đổi được ghi lại sau 900ms, kèm thumbnail.
  useEffect(() => {
    store.onAutosave(() => {
      const current = store.document;
      if (filledSlotCount(current) === 0) return;
      const currentTemplate = getTemplate(current.templateId);
      void (async () => {
        try {
          const canvas = renderToCanvas(current, currentTemplate, 340, {
            photos: store.images(),
            filterCache: cache,
            showEmptySlots: false,
          });
          const thumbnail = canvas.toDataURL('image/jpeg', 0.72);
          canvas.width = 0;
          canvas.height = 0;
          await saveSession(current, thumbnail);
        } catch (error) {
          // Không lưu được thì vẫn giữ nguyên phiên đang mở, nhưng phải nói rõ
          // đây là lỗi dung lượng thay vì để người dùng tưởng ảnh đã an toàn.
          if (isStorageQuotaError(error)) toast.notifyError(t('pwa.storageNearFull'));
        }
      })();
    });
    return () => store.onAutosave(() => undefined);
  }, [store, cache, t, toast]);

  // Ghi lại lần cuối khi rời trang.
  useEffect(() => {
    return () => {
      store.flushSave();
    };
  }, [store]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey;
      if (!meta) {
        if (event.key === 'Escape') {
          setSelectedSlot(null);
          setSelectedOverlayId(null);
        }
        return;
      }
      if (event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) store.redo();
        else store.undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  const handleTransform = useCallback(
    (patch: Partial<PhotoTransform>) => {
      if (selectedSlot === null) return;
      store.update((d) => setSlotTransform(d, selectedSlot, patch), `tf:${selectedSlot}`);
    },
    [selectedSlot, store],
  );

  const handleAdjust = useCallback(
    (patch: Partial<PhotoAdjustment>) => {
      if (selectedSlot === null) return;
      store.update((d) => setSlotAdjustment(d, selectedSlot, patch), `adj:${selectedSlot}`);
    },
    [selectedSlot, store],
  );

  const handleReset = useCallback(() => {
    if (selectedSlot === null) return;
    store.update((d) => resetSlot(d, selectedSlot));
  }, [selectedSlot, store]);

  const handleApplyAll = useCallback(
    (adjustment: PhotoAdjustment) => {
      store.update((d) => applyAdjustmentToAll(d, adjustment));
      toast.notify(t('studio.gradeApplied'));
    },
    [store, t, toast],
  );

  const handleAddText = useCallback(() => {
    const overlay = createTextOverlay({
      x: Math.round(template.width / 2),
      y: Math.round(template.height * 0.5),
      size: Math.round(template.width * 0.07),
      text: t('studio.defaultText'),
      color: '#FBF3E9',
    });
    store.update((d) => addOverlay(d, overlay));
    setSelectedOverlayId(overlay.id);
    setSelectedSlot(null);
    setSelectedPhotoLayerId(null);
    setTab('layers');
  }, [store, t, template.height, template.width]);

  const handleAddSticker = useCallback(
    (shape: Parameters<typeof createStickerOverlay>[0]) => {
      const overlay = createStickerOverlay(
        shape,
        Math.round(template.width * 0.7),
        Math.round(template.height * 0.35),
        Math.round(template.width * 0.09),
        '#A85255',
      );
      store.update((d) => addOverlay(d, overlay));
      setSelectedOverlayId(overlay.id);
      setSelectedSlot(null);
      setSelectedPhotoLayerId(null);
    },
    [store, template.height, template.width],
  );

  const handleUpdateOverlay = useCallback(
    (id: string, patch: Parameters<typeof updateOverlay>[2]) => {
      store.update((d) => updateOverlay(d, id, patch), `ov:${id}`);
    },
    [store],
  );

  const handleMoveOverlay = useCallback(
    (id: string, x: number, y: number) => {
      store.update((d) => updateOverlay(d, id, { x, y }), `mv:${id}`);
    },
    [store],
  );

  const handleRemoveOverlay = useCallback(
    (id: string) => {
      store.update((d) => removeOverlay(d, id));
      setSelectedOverlayId(null);
    },
    [store],
  );

  /** Upload ảnh để dùng làm background — trả về photoId. */
  const handleAddBgPhoto = useCallback(
    async (file: File): Promise<string | null> => {
      const MAX = 24 * 1024 * 1024;
      if (file.size > MAX) {
        toast.notifyError(t('booth.uploadTooLarge', { name: file.name }));
        return null;
      }
      let width = 0;
      let height = 0;
      try {
        if (typeof createImageBitmap === 'function') {
          const bm = await createImageBitmap(file);
          width = bm.width;
          height = bm.height;
          bm.close();
        } else {
          await new Promise<void>((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => { width = img.naturalWidth; height = img.naturalHeight; URL.revokeObjectURL(url); resolve(); };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
            img.src = url;
          });
        }
      } catch {
        toast.notifyError(t('booth.uploadFailed', { name: file.name }));
        return null;
      }
      const current = store.document;
      const asset = await store.addPhoto(file, {
        sessionId: current.id,
        slotIndex: -1,
        width,
        height,
        source: 'upload',
        mirrored: false,
      });
      return asset.id;
    },
    [store, t, toast],
  );

  /** Thêm ảnh tải lên vào photoLayers dưới dạng lớp ảnh tự do. */
  const handleAddPhotoLayer = useCallback(
    async (file: File) => {
      const MAX = 24 * 1024 * 1024;
      if (file.size > MAX) {
        toast.notifyError(t('booth.uploadTooLarge', { name: file.name }));
        return;
      }
      let width = 0;
      let height = 0;
      try {
        if (typeof createImageBitmap === 'function') {
          const bm = await createImageBitmap(file);
          width = bm.width;
          height = bm.height;
          bm.close();
        } else {
          await new Promise<void>((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => { width = img.naturalWidth; height = img.naturalHeight; URL.revokeObjectURL(url); resolve(); };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
            img.src = url;
          });
        }
      } catch {
        toast.notifyError(t('booth.uploadFailed', { name: file.name }));
        return;
      }

      const current = store.document;
      const asset = await store.addPhoto(file, {
        sessionId: current.id,
        slotIndex: -1,
        width,
        height,
        source: 'upload',
        mirrored: false,
      });

      // Kích thước mặc định: 60% chiều rộng template, giữ tỉ lệ ảnh gốc
      const tw = template.width;
      const th = template.height;
      const targetW = Math.round(tw * 0.6);
      const aspect = width > 0 && height > 0 ? height / width : 1;
      const targetH = Math.round(targetW * aspect);

      const layer = createPhotoLayer({
        photoId: asset.id,
        x: Math.round((tw - targetW) / 2),
        y: Math.round((th - targetH) / 2),
        w: targetW,
        h: targetH,
        label: file.name.replace(/\.[^.]+$/, '').slice(0, 30),
        shape: 'rounded',
        shadow: 0.3,
      });

      store.update((d) => addPhotoLayer(d, layer));
      setSelectedPhotoLayerId(layer.id);
      setSelectedOverlayId(null);
      setSelectedSlot(null);
      setTab('composition');
    },
    [store, t, toast, template.height, template.width],
  );

  const handleUpdatePhotoLayer = useCallback(
    (id: string, patch: Parameters<typeof updatePhotoLayer>[2]) => {
      store.update((d) => updatePhotoLayer(d, id, patch), `pl:${id}`);
    },
    [store],
  );

  const handleMovePhotoLayer = useCallback(
    (id: string, x: number, y: number) => {
      store.update((d) => updatePhotoLayer(d, id, { x, y }), `pl-mv:${id}`);
    },
    [store],
  );

  const handleResizePhotoLayer = useCallback(
    (id: string, x: number, y: number, w: number, h: number) => {
      store.update((d) => updatePhotoLayer(d, id, { x, y, w, h }), `pl-rs:${id}`);
    },
    [store],
  );

  const handleRemovePhotoLayer = useCallback(
    (id: string) => {
      store.update((d) => removePhotoLayer(d, id));
      setSelectedPhotoLayerId(null);
    },
    [store],
  );

  const handleDuplicatePhotoLayer = useCallback(
    (id: string) => {
      store.update((d) => duplicatePhotoLayer(d, id));
    },
    [store],
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-paper text-ink">
      <header className="z-40 shrink-0 border-b border-line bg-paper/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1700px] items-center justify-between gap-3 px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {/* Trên di động, nút quay lại hữu ích hơn wordmark: người dùng đang
                trong trình chỉnh sửa toàn màn hình và cần đường về buồng chụp. */}
            <Link
              to="/booth"
              aria-label={t('studio.booth')}
              className="grid h-9 w-9 place-items-center rounded-full text-ink-2 transition-colors hover:bg-sand hover:text-ink sm:hidden"
            >
              <Icon name="chevron-left" size={18} />
            </Link>
            <span className="hidden sm:inline-flex">
              <Wordmark size="sm" />
            </span>
            <span className="hidden h-4 w-px bg-line sm:block" />
            <Link
              to="/booth"
              className="label-sm hidden items-center gap-1.5 text-ink-3 transition-colors hover:text-ink sm:flex"
            >
              <Icon name="chevron-left" size={12} />
              {t('studio.booth')}
            </Link>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => store.undo()}
              disabled={!canUndo}
              aria-label={t('studio.undo')}
              className="grid h-9 w-9 place-items-center rounded-full text-ink-2 transition-colors hover:bg-sand hover:text-ink disabled:opacity-25"
            >
              <Icon name="undo" size={16} />
            </button>
            <button
              type="button"
              onClick={() => store.redo()}
              disabled={!canRedo}
              aria-label={t('studio.redo')}
              className="grid h-9 w-9 place-items-center rounded-full text-ink-2 transition-colors hover:bg-sand hover:text-ink disabled:opacity-25"
            >
              <Icon name="redo" size={16} />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <LanguageToggle />
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              disabled={!hasPhotos}
              className={buttonStyles('accent', 'sm')}
            >
              {t('studio.export')}
              <Icon name="download" size={13} />
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1700px] min-h-0 flex-1 flex-col lg:flex-row">
        <main className="order-1 flex h-[54dvh] shrink-0 flex-col p-3 md:p-5 lg:order-2 lg:h-auto lg:min-h-0 lg:flex-1 lg:p-6 xl:p-8">
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-night/10 bg-night-deep shadow-night">
            <div aria-hidden="true" className="safelight" />

            <div className="relative z-10 hidden shrink-0 items-center justify-between gap-3 border-b border-line-night/70 px-4 py-2.5 sm:flex">
              <p className="label-sm truncate text-night-ink-3">
                {templateName(locale, template.id, template.name)}
              </p>
              <span className="label-mono tabular shrink-0 text-night-ink-3">
                {t('studio.frameCount', {
                  filled: doc.slots.filter((item) => item.photoId).length,
                  total: slotCount,
                })}
              </span>
            </div>

            <div className="relative z-10 min-h-0 flex-1 p-3 pb-4 md:p-5 md:pb-6">
              <FitStage aspect={template.width / template.height} padding={2}>
                <StudioCanvas
                  doc={doc}
                  template={template}
                  photos={images}
                  filterCache={cache}
                  selectedSlot={selectedSlot}
                  selectedOverlayId={selectedOverlayId}
                  selectedPhotoLayerId={selectedPhotoLayerId}
                  onSelectSlot={(index) => {
                    setSelectedSlot(index);
                    setSelectedOverlayId(null);
                    setSelectedPhotoLayerId(null);
                    if (index !== null) setTab('edit');
                  }}
                  onSelectOverlay={(id) => {
                    setSelectedOverlayId(id);
                    setSelectedSlot(null);
                    setSelectedPhotoLayerId(null);
                  }}
                  onSelectPhotoLayer={(id) => {
                    setSelectedPhotoLayerId(id);
                    setSelectedSlot(null);
                    setSelectedOverlayId(null);
                    if (id) setTab('composition');
                  }}
                  onTransformSlot={(index, patch) =>
                    store.update((d) => setSlotTransform(d, index, patch), `tf:${index}`)
                  }
                  onMoveOverlay={handleMoveOverlay}
                  onMovePhotoLayer={handleMovePhotoLayer}
                  onResizePhotoLayer={handleResizePhotoLayer}
                />
              </FitStage>
            </div>

            {!hasPhotos ? (
              <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-center md:inset-x-5 md:bottom-4">
                <div className="pointer-events-auto flex w-full max-w-md flex-col items-start gap-3 rounded-md border border-line-night bg-night-2/95 px-4 py-3.5 shadow-night backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5">
                  <div>
                    <p className="font-display text-[1.1rem] leading-tight text-night-ink">
                      {t('studio.emptyTitle')}
                    </p>
                    <p className="mt-1 max-w-[19rem] text-caption leading-relaxed text-night-ink-3">
                      {t('studio.emptyBody')}
                    </p>
                  </div>
                  <Link to="/booth" className={buttonStyles('accent', 'sm')}>
                    {t('studio.openBooth')}
                    <Icon name="arrow-up-right" size={12} />
                  </Link>
                </div>
              </div>
            ) : null}
          </div>
        </main>

        <aside className="order-2 flex min-h-0 flex-1 flex-col border-t border-line bg-card lg:order-1 lg:w-[348px] lg:flex-none lg:border-r lg:border-t-0 xl:w-[380px]">
          <div className="shrink-0 border-b border-line p-3">
            <div
              role="group"
              aria-label={t('studio.tools')}
              className="flex gap-1 rounded-full border border-line bg-paper p-1"
            >
              {TABS.map((item) => {
                const active = item.value === tab;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setTab(item.value)}
                    aria-pressed={active}
                    className={[
                      'flex flex-1 flex-col items-center justify-center gap-1 rounded-full py-2 transition-colors',
                      active
                        ? 'bg-ink text-paper shadow-pill'
                        : 'text-ink-3 hover:bg-sand hover:text-ink',
                    ].join(' ')}
                  >
                    <Icon name={item.icon} size={14} />
                    <span className="label-sm">{t(item.labelKey)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="scrollbar-thin flex-1 overflow-y-auto p-4 md:p-5">
            {tab === 'frames' ? (
              <FramesPanel
                templateId={doc.templateId}
                onSelect={(id) => {
                  store.update((d) => setTemplate(d, id));
                  setSelectedSlot(null);
                }}
              />
            ) : null}

            {tab === 'film' ? (
              <FilmPanel
                filterId={doc.filterId}
                onSelect={(id) => store.update((d) => setFilter(d, id))}
              />
            ) : null}

            {tab === 'edit' ? (
              <EditPanel
                doc={doc}
                selectedSlot={selectedSlot}
                onSelectSlot={setSelectedSlot}
                onTransform={handleTransform}
                onAdjust={handleAdjust}
                onReset={handleReset}
                onApplyAll={handleApplyAll}
              />
            ) : null}

            {tab === 'background' ? (
              <BackgroundPanel
                doc={doc}
                template={template}
                photos={images}
                onChangeBackground={(patch) => store.update((d) => setBackground(d, patch), 'bg')}
                onChangeFrame={(patch) => store.update((d) => setFrame(d, patch), 'fr')}
                onAddBgPhoto={handleAddBgPhoto}
              />
            ) : null}

            {tab === 'composition' ? (
              <CompositionPanel
                doc={doc}
                selectedPhotoLayerId={selectedPhotoLayerId}
                onSelectPhotoLayer={setSelectedPhotoLayerId}
                onUpdatePhotoLayer={handleUpdatePhotoLayer}
                onRemovePhotoLayer={handleRemovePhotoLayer}
                onDuplicatePhotoLayer={handleDuplicatePhotoLayer}
                onMoveLayer={(id, delta) => store.update((d) => movePhotoLayer(d, id, delta))}
                onAddPhoto={handleAddPhotoLayer}
              />
            ) : null}

            {tab === 'motion' ? (
              <MotionPanel doc={doc} images={images} filterCache={cache} locale={locale} />
            ) : null}

            {tab === 'layers' ? (
              <LayersPanel
                doc={doc}
                selectedOverlayId={selectedOverlayId}
                onSelectOverlay={setSelectedOverlayId}
                onCaption={(value) => store.update((d) => setCaption(d, value), 'caption')}
                onAddText={handleAddText}
                onAddSticker={handleAddSticker}
                onUpdateOverlay={handleUpdateOverlay}
                onRemoveOverlay={handleRemoveOverlay}
                onDuplicateOverlay={(id) => store.update((d) => duplicateOverlay(d, id))}
              />
            ) : null}
          </div>
        </aside>
      </div>

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        doc={doc}
        template={template}
        photos={images}
        filterCache={cache}
      />
    </div>
  );
}
