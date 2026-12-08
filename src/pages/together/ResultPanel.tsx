import { formatBytes } from '../../core/export/encode';
import type { TogetherSnapshot } from '../../core/together/room';
import { useI18n } from '../../i18n';
import { buttonStyles } from '../../ui/Button';
import { Icon } from '../../ui/icons';

interface ResultPanelProps {
  snapshot: TogetherSnapshot;
  onDownload: () => void;
  onShare: () => void;
  onSave: () => void;
  onRetake: () => void;
  onRetry: () => void;
}

export function ResultPanel({
  snapshot,
  onDownload,
  onShare,
  onSave,
  onRetake,
  onRetry,
}: ResultPanelProps) {
  const { t, locale, formatNumber } = useI18n();
  const saved = Boolean(snapshot.savedTitle);
  const failed = !snapshot.resultUrl;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-9">
      <div className="flex items-center justify-center rounded-lg border border-line-night bg-night-2 p-3 shadow-night md:p-5">
        {snapshot.resultUrl ? (
          <img
            src={snapshot.resultUrl}
            alt={t('together.resultTitle')}
            className="max-h-[74vh] w-auto max-w-full rounded-[3px] object-contain shadow-night"
          />
        ) : (
          <div className="flex flex-col items-center gap-4 py-20 text-center">
            <p className="text-sm text-night-ink-3">{t('together.needEveryone')}</p>
            <button type="button" onClick={onRetry} className={buttonStyles('ghost-dark', 'sm')}>
              <Icon name="refresh" size={12} />
              {t('together.retake')}
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-4">
        <div>
          <p className="label-sm text-accent-lift">{t('together.resultReady')}</p>
          <h2 className="mt-2 font-display text-[2rem] leading-tight">{t('together.resultTitle')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-night-ink-3">{t('together.resultBody')}</p>
        </div>

        {snapshot.resultBlob ? (
          <p className="tabular font-mono text-label uppercase tracking-[0.14em] text-night-ink-3">
            {formatNumber(snapshot.resultWidth)} × {formatNumber(snapshot.resultHeight)} ·{' '}
            {formatBytes(snapshot.resultBlob.size, locale)}
          </p>
        ) : null}

        {snapshot.consensus ? (
          <div className="rounded-md border border-line-night bg-night-2 p-3.5">
            {snapshot.consensus.complete ? (
              <p className="text-caption leading-relaxed text-night-ink-2">
                {t('together.consensusOk', {
                  participants: formatNumber(snapshot.consensus.participants),
                  slots: formatNumber(snapshot.consensus.slots),
                })}
              </p>
            ) : (
              <p className="text-caption leading-relaxed text-accent-lift">
                {t('together.consensusBad', {
                  names: snapshot.consensus.mismatches
                    .map((item) => `${item.name} (${item.reason})`)
                    .join(', '),
                })}
              </p>
            )}
            <p className="mt-1.5 text-label leading-relaxed text-night-ink-3">
              {t('together.consensusDetail')}
            </p>
          </div>
        ) : snapshot.resultBlob ? (
          <p className="font-mono text-label uppercase tracking-[0.14em] text-night-ink-3">
            {t('together.consensusPending')}
          </p>
        ) : null}

        {snapshot.recovery?.recovered ? (
          <p className="text-label leading-relaxed text-night-ink-3">
            {t('together.recoveryRecovered', {
              count: formatNumber(snapshot.recovery.recovered),
            })}
          </p>
        ) : null}
        {snapshot.recovery?.placeholders ? (
          <p className="text-label leading-relaxed text-accent-lift/90">
            {t('together.recoveryMissing', {
              count: formatNumber(snapshot.recovery.placeholders),
            })}
          </p>
        ) : null}

        {snapshot.missing.length > 0 ? (
          <div className="rounded-md border border-accent-lift/35 bg-accent-lift/10 p-3.5">
            <p className="text-caption leading-relaxed text-accent-lift">
              {t('together.partialResult')}
            </p>
            <ul className="mt-1.5 space-y-0.5">
              {snapshot.missing.map((name) => (
                <li key={name} className="text-label text-night-ink-3">
                  {t('together.frameMissing', { name })}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onDownload}
            disabled={failed}
            className={buttonStyles('light', 'md')}
          >
            <Icon name="download" size={14} />
            {t('together.download')}
          </button>
          <button
            type="button"
            onClick={onShare}
            disabled={failed}
            className={buttonStyles('ghost-dark', 'md')}
          >
            <Icon name="share" size={14} />
            {t('together.shareResult')}
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={failed || saved}
            className={buttonStyles('ghost-dark', 'md')}
          >
            <Icon name={saved ? 'check' : 'image'} size={14} />
            {saved ? t('together.saved') : t('together.saveToMemories')}
          </button>
          <button
            type="button"
            onClick={onRetake}
            className={`${buttonStyles('quiet', 'md')} text-night-ink-3 hover:text-night-ink`}
          >
            <Icon name="refresh" size={14} />
            {t('together.retake')}
          </button>
        </div>

        <p className="text-label leading-relaxed text-night-ink-3">{t('together.privacyBody')}</p>
      </div>
    </div>
  );
}
