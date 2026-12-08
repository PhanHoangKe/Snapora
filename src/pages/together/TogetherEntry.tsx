import { useSyncExternalStore, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { SignalStatus } from '../../core/together/signalClient';
import { formatRoomCode, MAX_PEERS } from '../../../shared/protocol.ts';
import { pwa } from '../../core/pwa/controller';
import { GROUP_LAYOUTS } from '../../core/together/layout';
import { useI18n } from '../../i18n';
import type { MessageKey, TranslationParams } from '../../i18n';
import { buttonStyles } from '../../ui/Button';
import { Icon } from '../../ui/icons';
import { LanguageToggle } from '../../ui/LanguageToggle';
import { Wordmark } from '../../ui/Wordmark';

const NAME_KEY = 'snapora.together.name';

function readName(): string {
  try {
    return window.localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function writeName(name: string): void {
  try {
    window.localStorage.setItem(NAME_KEY, name);
  } catch {
    // Chế độ riêng tư chặn localStorage: không sao, chỉ mất phần ghi nhớ tên.
  }
}

interface TogetherEntryProps {
  busy: boolean;
  error: MessageKey | null;
  errorParams: TranslationParams | null;
  status: SignalStatus;
  initialCode: string;
  onCreate: (name: string) => void;
  onJoin: (code: string, name: string) => void;
  onRetry: () => void;
}

/*
 * Sảnh nhóm nằm trong "thế giới giấy": người dùng đang mời nhau vào chụp, chưa
 * phải đang nhìn vào ống kính. Khi vào phòng, giao diện mới chuyển sang phòng tối.
 */
export function TogetherEntry({
  busy,
  error,
  errorParams,
  status,
  initialCode,
  onCreate,
  onJoin,
  onRetry,
}: TogetherEntryProps) {
  const { t, tp } = useI18n();
  const [name, setName] = useState(readName);
  const [code, setCode] = useState(initialCode ? formatRoomCode(initialCode) : '');
  const connection = useSyncExternalStore(pwa.subscribe, pwa.getSnapshot, pwa.getSnapshot);

  const offline = status === 'failed' || !connection.online;

  const submitCreate = (event: FormEvent): void => {
    event.preventDefault();
    writeName(name.trim());
    onCreate(name);
  };

  const submitJoin = (event: FormEvent): void => {
    event.preventDefault();
    writeName(name.trim());
    onJoin(code, name);
  };

  const field =
    'mt-2 h-11 w-full rounded-sm border border-line-strong bg-paper px-3 text-sm text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-ink';

  return (
    <div className="relative min-h-dvh bg-paper text-ink">
      <header className="mx-auto flex h-16 w-full max-w-[1180px] items-center justify-between gap-4 px-5 md:px-10">
        <Link to="/" aria-label={t('nav.home')} className="transition-opacity hover:opacity-70">
          <Wordmark size="sm" asLink={false} />
        </Link>
        <div className="flex items-center gap-3">
          <LanguageToggle />
          <Link
            to="/booth"
            className="label-sm hidden items-center gap-1.5 text-ink-3 transition-colors hover:text-ink sm:flex"
          >
            {t('nav.enterBooth')}
            <Icon name="arrow-up-right" size={11} />
          </Link>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1180px] px-5 pb-20 pt-6 md:px-10 md:pt-10">
        <p className="label-sm text-ink-3">{t('together.eyebrow')}</p>
        <h1 className="mt-4 font-display text-[clamp(2rem,4.4vw,3.6rem)] leading-[1.0] tracking-[-0.02em]">
          {t('together.titleLine1')}
          <br />
          <span className="italic text-ink-3">{t('together.titleLine2')}</span>
        </h1>
        <p className="mt-5 max-w-[46ch] text-base leading-relaxed text-ink-2">
          {t('together.lead')}
        </p>

        <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-12">
          <form
            onSubmit={submitCreate}
            className="order-1 flex flex-col gap-5 rounded-md border border-line bg-card p-6 shadow-print md:p-7"
          >
            <label className="block">
              <span className="label-sm text-ink-3">{t('together.nameLabel')}</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value.slice(0, 24))}
                placeholder={t('together.namePlaceholder')}
                maxLength={24}
                autoComplete="given-name"
                className={field}
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <button type="submit" disabled={busy} className={buttonStyles('primary', 'md')}>
                {busy ? t('together.creating') : t('together.create')}
              </button>
              <p className="self-center text-caption leading-snug text-ink-2">
                {t('together.createHint')}
              </p>
            </div>

            <div className="flex items-center gap-3 py-1">
              <span className="h-px flex-1 bg-line" />
              <span className="label-sm text-ink-3">{t('together.orDivider')}</span>
              <span className="h-px flex-1 bg-line" />
            </div>

            <label className="block">
              <span className="label-sm text-ink-3">{t('together.codeLabel')}</span>
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase().slice(0, 12))}
                placeholder={t('together.codePlaceholder')}
                inputMode="text"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                className={`${field} font-mono tracking-[0.18em] placeholder:tracking-normal`}
              />
            </label>

            <button
              type="button"
              onClick={submitJoin}
              disabled={busy}
              className={buttonStyles('ghost', 'md')}
            >
              {busy ? t('together.joining') : t('together.enter')}
              <Icon name="arrow-up-right" size={13} />
            </button>

            <p className="text-caption leading-snug text-ink-2">{t('together.joinHint')}</p>

            {error ? (
              <p
                role="alert"
                className="rounded-xs border border-accent/40 bg-accent-soft/60 px-3 py-2 text-caption leading-snug text-accent-hover"
              >
                {t(error, errorParams ?? undefined)}
              </p>
            ) : null}
          </form>

          <div className="order-2 flex flex-col gap-5">
            <div className="rounded-md border border-line bg-card p-6 shadow-print">
              <div className="flex items-start gap-3">
                <Icon name="shield" size={16} className="mt-0.5 shrink-0 text-accent" />
                <div>
                  <h2 className="text-sm font-medium text-ink">{t('together.privacyTitle')}</h2>
                  <p className="mt-1.5 text-caption leading-relaxed text-ink-2">
                    {t('together.privacyBody')}
                  </p>
                </div>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line shadow-print">
              <div className="bg-card p-4">
                <dt className="label-sm text-ink-3">{t('together.eyebrow')}</dt>
                <dd className="mt-1 text-sm text-ink">{tp('unit.people', MAX_PEERS)}</dd>
              </div>
              <div className="bg-card p-4">
                <dt className="label-sm text-ink-3">{t('together.layout')}</dt>
                <dd className="mt-1 text-sm text-ink">
                  {tp('unit.layouts', GROUP_LAYOUTS.length)}
                </dd>
              </div>
            </dl>

            <p className="text-label leading-relaxed text-ink-3">
              {t('together.expiry', { minutes: 30 })}
            </p>

            {offline ? (
              <div className="rounded-md border border-accent/40 bg-accent-soft/50 p-5">
                <h2 className="text-sm font-medium text-accent-hover">{t('together.statusOffline')}</h2>
                <p className="mt-1.5 text-caption leading-relaxed text-ink-2">
                  {t('together.statusOfflineBody')}
                </p>
                {!connection.online ? (
                  <p className="mt-1 text-caption leading-relaxed text-ink-2">
                    {t('pwa.togetherOffline')}
                  </p>
                ) : null}
                <button type="button" onClick={onRetry} className={`${buttonStyles('ghost', 'sm')} mt-4`}>
                  <Icon name="refresh" size={12} />
                  {t('together.retry')}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
