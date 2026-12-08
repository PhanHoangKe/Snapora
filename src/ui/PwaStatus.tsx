import { useSyncExternalStore } from 'react';
import { pwa } from '../core/pwa/controller';
import { useI18n } from '../i18n';
import { buttonStyles } from './Button';

/**
 * Thanh trạng thái tối thiểu: chỉ hiện khi có điều người dùng cần biết ngay.
 * Không hiện banner "đã online" — im lặng khi mọi thứ bình thường là đúng.
 */
export function PwaStatus() {
  const { t } = useI18n();
  const state = useSyncExternalStore(pwa.subscribe, pwa.getSnapshot, pwa.getSnapshot);
  const visible = !state.online || state.storage === 'memory' || state.updateAvailable || state.updateReady;
  if (!visible) return null;

  return (
    <div
      role="status"
      className="fixed bottom-0 left-0 right-0 z-[90] flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-night-ink/12 bg-night/95 px-4 py-2.5 text-center text-caption leading-snug text-night-ink/80 shadow-lg backdrop-blur-sm"
    >
      {!state.online ? (
        <span>
          <strong className="font-medium text-night-ink">{t('pwa.offline')}</strong> — {t('pwa.offlineLocal')}
        </span>
      ) : null}
      {state.storage === 'memory' ? <span>{t('pwa.storageTemporary')}</span> : null}
      {state.updateReady ? (
        <span className="flex items-center gap-2">
          {t('pwa.updateReady')}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={buttonStyles('ghost-dark', 'sm')}
          >
            {t('common.reload')}
          </button>
        </span>
      ) : state.updateAvailable ? (
        <span className="flex items-center gap-2">
          {t('pwa.updateAvailable')}
          <button
            type="button"
            onClick={() => pwa.applyUpdate()}
            className={buttonStyles('ghost-dark', 'sm')}
          >
            {t('pwa.updateNow')}
          </button>
        </span>
      ) : null}
    </div>
  );
}
