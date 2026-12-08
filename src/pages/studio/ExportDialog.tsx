import { useEffect, useMemo, useState } from 'react';
import { describeError } from '../../core/errors';
import type { FilterCache } from '../../core/render/filterCache';
import { renderToCanvas } from '../../core/render/renderer';
import type { Template } from '../../core/templates/types';
import type { PhotoId, SnaporaDocument } from '../../core/types';
import {
  FORMAT_LABEL,
  applyJpegDensity,
  buildFilename,
  computePrintInfo,
  downloadBlob,
  encodeCanvas,
  formatBytes,
  shareBlob,
  supportsFormat,
} from '../../core/export/encode';
import type { ExportFormat } from '../../core/export/encode';
import { useI18n } from '../../i18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Segmented, Slider } from '../../ui/controls';
import { Icon } from '../../ui/icons';
import { useToast } from '../../ui/Toast';

type SizeOption = 'standard' | 'large' | 'social';

interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
  doc: SnaporaDocument;
  template: Template;
  photos: ReadonlyMap<PhotoId, CanvasImageSource>;
  filterCache: FilterCache;
}

export function ExportDialog({
  open,
  onClose,
  doc,
  template,
  photos,
  filterCache,
}: ExportDialogProps) {
  const { t, locale, formatNumber } = useI18n();
  const toast = useToast();
  const [format, setFormat] = useState<ExportFormat>('jpeg');
  const [size, setSize] = useState<SizeOption>('standard');
  const [quality, setQuality] = useState(0.94);
  const [webpSupported, setWebpSupported] = useState(true);
  const [busy, setBusy] = useState(false);
  const [lastSize, setLastSize] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void supportsFormat('webp').then((supported) => {
      if (!cancelled) setWebpSupported(supported);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const width = useMemo(() => {
    if (size === 'social') return 1080;
    if (size === 'large') return Math.round(template.width * 2);
    return template.width;
  }, [size, template.width]);

  const height = Math.round((width * template.height) / template.width);
  const print = computePrintInfo(template, width);

  const render = async (): Promise<Blob> => {
    const canvas = renderToCanvas(doc, template, width, {
      photos,
      filterCache,
      showEmptySlots: false,
      locale,
    });
    try {
      const blob = await encodeCanvas(canvas, { format, width, quality });
      // Ghi đúng DPI vào JPEG để hộp thoại in mặc định đúng khổ giấy.
      if (format === 'jpeg' && print) {
        return await applyJpegDensity(blob, print.dpi);
      }
      return blob;
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  };

  const handleDownload = async () => {
    setBusy(true);
    try {
      const blob = await render();
      downloadBlob(blob, buildFilename(template, format));
      setLastSize(blob.size);
      toast.notify(t('export.done', { width, height }));
    } catch (error) {
      const described = describeError(error);
      toast.notifyError(t(described.code, described.params));
    } finally {
      setBusy(false);
    }
  };

  const handleShare = async () => {
    setBusy(true);
    try {
      const blob = await render();
      const outcome = await shareBlob(
        blob,
        buildFilename(template, format),
        'Snapora',
        doc.caption || 'Snapora',
      );
      if (outcome === 'unsupported') {
        downloadBlob(blob, buildFilename(template, format));
        toast.notify(t('export.shareUnsupported'));
      } else if (outcome === 'shared') {
        toast.notify(t('export.shared'));
      }
    } catch (error) {
      const described = describeError(error);
      toast.notifyError(t(described.code, described.params));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('export.title')}
      description={t('export.description', { width, height })}
      width="md"
      footer={
        <>
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="ghost"
            onClick={() => void handleShare()}
            disabled={busy}
            icon={<Icon name="share" size={14} />}
          >
            {t('export.share')}
          </Button>
          <Button
            variant="primary"
            onClick={() => void handleDownload()}
            disabled={busy}
            icon={<Icon name="download" size={14} />}
          >
            {busy ? t('export.rendering') : t('export.download')}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div>
          <p className="label-sm mb-2 text-ink-3">{t('export.format')}</p>
          <Segmented
            label={t('export.formatLabel')}
            tone="light"
            value={format}
            onChange={(value) => setFormat(value)}
            options={[
              { value: 'jpeg', label: FORMAT_LABEL.jpeg },
              { value: 'png', label: FORMAT_LABEL.png },
              {
                value: 'webp',
                label: webpSupported ? FORMAT_LABEL.webp : t('export.webpUnavailable'),
              },
            ]}
          />
          {!webpSupported ? (
            <p className="mt-2 text-label text-ink-3">{t('export.webpNote')}</p>
          ) : null}
        </div>

        <div>
          <p className="label-sm mb-2 text-ink-3">{t('export.size')}</p>
          <Segmented
            label={t('export.sizeLabel')}
            tone="light"
            value={size}
            onChange={(value) => setSize(value)}
            options={[
              { value: 'standard', label: t('export.sizeStandard') },
              { value: 'large', label: t('export.sizeLarge') },
              { value: 'social', label: t('export.sizeSocial') },
            ]}
          />
          <dl className="mt-3 grid grid-cols-2 gap-y-1.5 border-t border-line pt-3">
            <dt className="label-sm text-ink-3">{t('export.pixels')}</dt>
            <dd className="tabular text-right font-mono text-label">
              {formatNumber(width)} × {formatNumber(height)}
            </dd>
            <dt className="label-sm text-ink-3">{t('export.printSize')}</dt>
            <dd className="tabular text-right font-mono text-label">
              {print
                ? t('export.inch', {
                    width: formatNumber(print.widthIn, { maximumFractionDigits: 1 }),
                    height: formatNumber(print.heightIn, { maximumFractionDigits: 1 }),
                  })
                : '—'}
            </dd>
            <dt className="label-sm text-ink-3">{t('export.dpi')}</dt>
            <dd className="tabular text-right font-mono text-label">
              {print ? t('export.dpiValue', { dpi: print.dpi }) : t('export.notPrintFrame')}
            </dd>
          </dl>
          <p className="mt-2 text-label leading-relaxed text-ink-3">
            {print ? t('export.dpiNote') : t('export.noPrintSize')}
          </p>
        </div>

        {format !== 'png' ? (
          <Slider
            label={t('export.quality')}
            min={0.5}
            max={1}
            step={0.01}
            value={quality}
            onChange={setQuality}
            format={(value) => `${Math.round(value * 100)}%`}
            hint={format === 'jpeg' ? t('export.qualityHint') : undefined}
          />
        ) : (
          <p className="text-label leading-relaxed text-ink-3">{t('export.pngNote')}</p>
        )}

        {lastSize !== null ? (
          <p className="border-t border-line pt-3 font-mono text-label text-ink-3">
            {t('export.lastFile', { size: formatBytes(lastSize, locale) })}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
