import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createDocument } from '../core/document/document';
import {
  clearAllData,
  deleteSession,
  getStorageSummary,
  listSessions,
  loadSession,
  readLastSessionId,
} from '../core/storage/repository';
import { pwa } from '../core/pwa/controller';
import type { SessionMeta } from '../core/types';
import { getTemplate } from '../core/templates';
import { formatBytes } from '../core/export/encode';
import { templateName, useI18n, usePageMeta } from '../i18n';
import { useStudioStore } from '../state/StudioContext';
import { buttonStyles } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { SiteFooter } from '../ui/SiteFooter';
import { SiteHeader } from '../ui/SiteHeader';
import { useToast } from '../ui/Toast';
import { Eyebrow } from '../ui/Wordmark';

interface Summary {
  sessionCount: number;
  photoCount: number;
  bytesUsed: number | null;
  quota: number | null;
  persistent: boolean;
  kind: 'indexeddb' | 'memory';
}

export function MemoriesPage() {
  const { t, tp, locale, formatDate } = useI18n();
  usePageMeta('memories.eyebrow', 'memories.note');
  const store = useStudioStore();
  const navigate = useNavigate();
  const toast = useToast();

  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [pendingDelete, setPendingDelete] = useState<SessionMeta | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [list, stats] = await Promise.all([listSessions(), getStorageSummary()]);
    setSessions(list);
    setSummary(stats);
    setLastId(readLastSessionId());
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const openSession = async (id: string) => {
    const stored = await loadSession(id);
    if (!stored) {
      toast.notifyError(t('error.sessionOpen'));
      return;
    }
    store.replace(stored.doc);
    await store.hydrateSessionPhotos(stored.doc.id);
    navigate('/studio');
  };

  const handleOpen = (meta: SessionMeta) => void openSession(meta.id);

  const handlePersist = async () => {
    const granted = await pwa.requestPersistence();
    if (granted) toast.notify(t('pwa.storagePersistDone'));
    await refresh();
  };

  const nearFull = Boolean(
    summary?.quota &&
      summary.bytesUsed !== null &&
      summary.bytesUsed / summary.quota > 0.85,
  );

  const handleDelete = async () => {
    if (!pendingDelete) return;
    await deleteSession(pendingDelete.id);
    setPendingDelete(null);
    await refresh();
    toast.notify(t('memories.sessionDeleted'));
  };

  const handleClearAll = async () => {
    await clearAllData();
    setConfirmClear(false);
    await refresh();
    toast.notify(t('memories.erasedAll'));
  };

  const startNew = () => {
    store.replace(createDocument('korean-four-cut'));
    navigate('/booth');
  };

  return (
    <div className="min-h-dvh bg-paper">
      <SiteHeader />

      <main className="mx-auto max-w-[1560px] px-5 pb-24 pt-[calc(var(--header-h)+3rem)] md:px-10">
        <div className="flex flex-col gap-6 border-b border-line pb-8 md:flex-row md:items-end md:justify-between">
          <div>
            <Eyebrow>{t('memories.eyebrow')}</Eyebrow>
            <h1 className="mt-5 font-display text-[clamp(2.4rem,5vw,4rem)] leading-[0.98]">
              {t('memories.titleLine1')}
              <br />
              <em className="italic">{t('memories.titleLine2')}</em>
            </h1>
          </div>
          <div className="flex flex-col items-start gap-3 md:items-end">
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={startNew} className={buttonStyles('primary', 'md')}>
                {t('memories.newSession')}
                <Icon name="plus" size={13} />
              </button>
              {lastId ? (
                <button
                  type="button"
                  onClick={() => void openSession(lastId)}
                  className={buttonStyles('ghost', 'md')}
                >
                  {t('memories.resumeLast')}
                </button>
              ) : null}
              <Link to="/booth" className={buttonStyles('ghost', 'md')}>
                {t('memories.backToBooth')}
              </Link>
            </div>
            <p className="max-w-sm text-caption leading-relaxed text-ink-3 md:text-right">
              {t('memories.note')}
            </p>
          </div>
        </div>

        {summary ? (
          <dl className="grid grid-cols-2 gap-x-8 gap-y-4 border-b border-line py-6 sm:grid-cols-4">
            <Stat label={t('memories.statSessions')} value={String(summary.sessionCount)} />
            <Stat label={t('memories.statPhotos')} value={String(summary.photoCount)} />
            <Stat
              label={t('memories.statDisk')}
              value={
                summary.bytesUsed !== null ? formatBytes(summary.bytesUsed, locale) : '—'
              }
            />
            <Stat
              label={t('memories.statQuota')}
              value={summary.quota !== null ? formatBytes(summary.quota, locale) : '—'}
            />
          </dl>
        ) : null}

        {summary ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-4">
            <p className="max-w-xl text-caption leading-relaxed text-ink-2">
              {summary.kind === 'memory'
                ? t('pwa.storageTemporary')
                : summary.persistent
                  ? t('pwa.storageDisk')
                  : t('pwa.storageNotPersistent')}
              {nearFull ? ` ${t('pwa.storageNearFull')}` : ''}
            </p>
            {summary.kind === 'indexeddb' && !summary.persistent ? (
              <button
                type="button"
                onClick={() => void handlePersist()}
                className={buttonStyles('ghost', 'sm')}
              >
                {t('pwa.storagePersist')}
              </button>
            ) : null}
          </div>
        ) : null}

        {loading ? (
          <p className="label mt-16 text-ink-3">{t('common.loading')}</p>
        ) : sessions.length === 0 ? (
          <div className="mx-auto mt-14 grid max-w-3xl gap-9 rounded-md border border-line bg-card px-6 py-10 shadow-print sm:grid-cols-[auto_1fr] sm:items-center sm:gap-10 sm:px-10 sm:py-12">
            {/* Chồng ảnh in trống: gợi ý điều sắp xuất hiện, không phải khung lỗi. */}
            <div aria-hidden="true" className="relative h-32 w-28 shrink-0">
              <span className="absolute left-0 top-3 h-28 w-[4.5rem] -rotate-6 rounded-xs border border-line bg-paper shadow-print" />
              <span className="absolute left-3 top-1.5 h-28 w-[4.5rem] rotate-3 rounded-xs border border-line bg-paper shadow-print" />
              <span className="absolute left-6 top-0 h-28 w-[4.5rem] rotate-[-1deg] rounded-xs border border-line-strong bg-paper shadow-print" />
              <span className="tape absolute left-9 top-0 h-3.5 w-10 -rotate-2 rounded-[1px]" />
            </div>
            <div>
              <p className="font-display text-[1.8rem] leading-tight">
                {t('memories.emptyTitle')}
              </p>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-2">
                {t('memories.emptyBody')}
              </p>
              <Link to="/booth" className={`${buttonStyles('primary', 'md')} mt-6`}>
                {t('nav.enterBooth')}
                <Icon name="arrow-up-right" size={13} />
              </Link>
            </div>
          </div>
        ) : (
          <ul className="mt-12 grid grid-cols-2 gap-x-5 gap-y-12 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {sessions.map((meta, index) => (
              <li key={meta.id}>
                <div
                  className={[
                    'group relative bg-card p-2 pb-6 shadow-print ring-1 ring-line/70 transition-transform duration-500 hover:rotate-0 hover:shadow-lift',
                    index % 2 === 0 ? 'rotate-[-0.6deg]' : 'rotate-[0.5deg]',
                  ].join(' ')}
                >
                  <span
                    aria-hidden="true"
                    className="tape absolute -top-2 left-1/2 h-4 w-14 -translate-x-1/2 -rotate-2 rounded-[1px]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleOpen(meta)}
                    className="block w-full text-left"
                    aria-label={t('memories.openSession', { title: meta.title })}
                  >
                    <div className="relative flex h-[240px] items-center justify-center overflow-hidden bg-sand/60 p-3 sm:h-[270px]">
                      {meta.thumbnail ? (
                        <img
                          src={meta.thumbnail}
                          alt=""
                          className="max-h-full max-w-full object-contain shadow-print transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <Icon name="image" size={26} className="text-ink-3/40" />
                      )}
                    </div>
                    <p className="mt-3 truncate px-1 font-display text-[1.05rem] leading-tight">
                      {meta.title}
                    </p>
                    <p className="label-sm mt-1.5 truncate px-1 text-ink-3">
                      {t('memories.meta', {
                        template: templateName(
                          locale,
                          meta.templateId,
                          getTemplate(meta.templateId).name,
                        ),
                        shots: tp('unit.shots', meta.photoCount),
                      })}
                    </p>
                    <p className="label-mono mt-1 truncate px-1 text-ink-3">
                      {formatDate(meta.updatedAt)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(meta)}
                    aria-label={t('memories.deleteSession', { title: meta.title })}
                    className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full border border-line bg-card/90 text-ink-2 opacity-100 backdrop-blur-sm transition-opacity hover:text-accent focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {sessions.length > 0 ? (
          <div className="mt-16 border-t border-line pt-6">
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="label text-ink-3 transition-colors hover:text-accent"
            >
              {t('memories.eraseAll')}
            </button>
          </div>
        ) : null}
      </main>

      <SiteFooter />

      <Dialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title={t('memories.deleteTitle')}
        description={t('memories.deleteBody')}
        width="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPendingDelete(null)}
              className={buttonStyles('quiet', 'md')}
            >
              {t('memories.deleteKeep')}
            </button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              className={buttonStyles('accent', 'md')}
            >
              {t('common.delete')}
            </button>
          </>
        }
      />

      <Dialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title={t('memories.clearTitle')}
        description={t('memories.clearBody')}
        width="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className={buttonStyles('quiet', 'md')}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => void handleClearAll()}
              className={buttonStyles('accent', 'md')}
            >
              {t('memories.clearConfirm')}
            </button>
          </>
        }
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="label-sm text-ink-3">{label}</dt>
      <dd className="tabular mt-1.5 font-mono text-base">{value}</dd>
    </div>
  );
}
