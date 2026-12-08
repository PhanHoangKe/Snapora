import { useState } from 'react';
import type { RefObject } from 'react';
import { FILM_PRESETS } from '../../core/color/presets';
import { getGroupLayout, GROUP_LAYOUTS, MIN_PEERS } from '../../core/together/layout';
import type { GroupLayoutId } from '../../core/together/layout';
import type { TogetherSnapshot } from '../../core/together/room';
import { STUDIO_SCENES } from '../../core/together/studio';
import type { CaptureMode, SeatAdjust } from '../../../shared/protocol.ts';
import { presetName, useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { buttonStyles } from '../../ui/Button';
import { Icon } from '../../ui/icons';
import { LanguageToggle } from '../../ui/LanguageToggle';
import { Wordmark } from '../../ui/Wordmark';
import { PeerTile } from './PeerTile';
import { ResultPanel } from './ResultPanel';
import { StudioStage } from './StudioStage';
import type { PreviewReport } from '../../core/together/preview';

const LAYOUT_LABEL: Record<GroupLayoutId, 'together.layoutRow' | 'together.layoutCollage' | 'together.layoutStrip'> = {
  studio: 'together.layoutRow',
  collage: 'together.layoutCollage',
  strip: 'together.layoutStrip',
};

const SCENE_LABEL: Record<string, MessageKey> = {
  seamless: 'together.sceneSeamless',
  window: 'together.sceneWindow',
  midnight: 'together.sceneMidnight',
  paper: 'together.scenePaper',
};

interface RoomViewProps {
  snapshot: TogetherSnapshot;
  localVideoRef: RefObject<HTMLVideoElement | null>;
  onLeave: () => void;
  onCopyLink: () => void;
  onReady: (value: boolean) => void;
  onConsent: (value: boolean) => void;
  onLayout: (id: GroupLayoutId) => void;
  onMode: (mode: CaptureMode) => void;
  onScene: (id: string) => void;
  onHarmonize: (value: number) => void;
  onSeat: (targetId: string, seat: SeatAdjust | null) => void;
  onFilter: (id: string) => void;
  onStart: () => void;
  onEnableCamera: () => void;
  onSwitchCamera: (deviceId: string) => void;
  onDownload: () => void;
  onShare: () => void;
  onSave: () => void;
  onRetake: () => void;
  onRetry: () => void;
}

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="block h-7 w-7 animate-spin rounded-full border border-line-night-strong border-t-night-ink"
    />
  );
}

export function RoomView({
  snapshot,
  localVideoRef,
  onLeave,
  onCopyLink,
  onReady,
  onConsent,
  onLayout,
  onMode,
  onScene,
  onHarmonize,
  onSeat,
  onFilter,
  onStart,
  onEnableCamera,
  onSwitchCamera,
  onDownload,
  onShare,
  onSave,
  onRetake,
  onRetry,
}: RoomViewProps) {
  const { t, locale, tp } = useI18n();
  const layout = getGroupLayout(snapshot.layoutId);
  const inResult = snapshot.phase === 'result';
  const capturing =
    snapshot.phase === 'countdown' ||
    snapshot.phase === 'collecting' ||
    snapshot.phase === 'composing';
  const self = snapshot.peers.find((peer) => peer.self);
  const everyoneReady =
    snapshot.peers.length >= MIN_PEERS &&
    snapshot.peers.every((peer) => peer.ready && peer.camera);
  const everyoneConsented =
    snapshot.peers.length >= MIN_PEERS && snapshot.peers.every((peer) => peer.consent);
  const dense = snapshot.peers.length > 3;
  const compact = snapshot.mode === 'studio';

  /**
   * Bố cục mà khung ngắm đang dựng.
   *
   * Chủ phòng cần nó để biết có được bấm chụp hay không: nếu ai đó bị cắt mất
   * đỉnh đầu hoặc ở quá xa, tấm ảnh sẽ sai ở tầng hình học và không phép ghép
   * nào sửa được. Chặn ở đây là cách duy nhất để lời hứa "ảnh tự nhiên" còn
   * đúng — báo lỗi sau khi chụp thì đã muộn.
   */
  const [framing, setFraming] = useState<PreviewReport | null>(null);
  const framingBlocked = snapshot.mode === 'studio' && (framing?.blocked.length ?? 0) > 0;

  return (
    <div className="on-dark relative flex min-h-dvh flex-col bg-night text-night-ink">
      <header className="sticky top-0 z-30 border-b border-line-night bg-night/95 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-[1500px] items-center gap-3 px-4 md:px-6">
          <Wordmark size="sm" />
          <span className="hidden h-4 w-px bg-line-night sm:block" />
          <span className="label-mono hidden text-night-ink-3 sm:inline">
            {t('together.roomTitle', { code: snapshot.code ?? '' })}
          </span>

          <div className="ml-auto flex items-center gap-1.5">
            {/* Bọc trong `span` thay vì đặt `hidden` lên chính nút: nút đã có
                `inline-flex` trong lớp nền, và hai lớp `display` cùng cấp thì
                bên nào thắng là do thứ tự trong tệp CSS, không do thứ tự viết. */}
            <span className="hidden md:inline-flex">
              <button
                type="button"
                onClick={onCopyLink}
                className={buttonStyles('ghost-dark', 'sm')}
              >
                <Icon name="share" size={12} />
                {t('together.copyLink')}
              </button>
            </span>
            <LanguageToggle tone="dark" />
            <button
              type="button"
              onClick={onLeave}
              className={`${buttonStyles('ghost-dark', 'sm')} ml-1`}
            >
              <Icon name="close" size={12} />
              <span className="hidden xs:inline">{t('together.leave')}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-5 md:px-6 md:py-7">
        <div className={inResult ? 'hidden' : 'grid gap-5 lg:grid-cols-[minmax(0,1fr)_330px]'}>
          <section aria-label={t('together.roomTitle', { code: snapshot.code ?? '' })}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="label-sm text-night-ink-3">
                {t('together.readyCount', {
                  ready: snapshot.peers.filter((peer) => peer.ready && peer.camera).length,
                  total: snapshot.peers.length,
                })}
              </p>
              <p className="label-mono text-night-ink-3">
                {tp('unit.people', snapshot.peers.length)}
              </p>
            </div>

            {snapshot.mode === 'studio' ? (
              <div className="mb-3">
                <StudioStage snapshot={snapshot} onSeat={onSeat} onReport={setFraming} />
              </div>
            ) : null}

            <div
              className={
                compact
                  ? 'grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5'
                  : snapshot.peers.length <= 1
                    ? 'mx-auto grid w-full max-w-[380px] grid-cols-1 gap-2'
                    : snapshot.peers.length === 2
                      ? 'mx-auto grid w-full max-w-[760px] grid-cols-2 gap-2'
                      : 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3'
              }
            >
              {snapshot.peers.map((peer) => (
                <PeerTile
                  key={peer.id}
                  peer={peer}
                  localVideoRef={peer.self ? localVideoRef : undefined}
                  dense={dense || compact}
                />
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {self?.camera ? (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line-night bg-night-2 px-2.5 py-1.5 font-mono text-micro uppercase tracking-[0.14em] text-night-ink-3">
                    <span className="h-1.5 w-1.5 rounded-full bg-sage-soft" />
                    {t('together.cameraOn')}
                  </span>
                  {snapshot.camera.devices.length > 1 ? (
                    <label className="inline-flex items-center gap-2 rounded-full border border-line-night px-2.5 py-1">
                      <span className="sr-only">{t('together.cameraOn')}</span>
                      <select
                        value={snapshot.camera.activeDeviceId ?? ''}
                        onChange={(event) => onSwitchCamera(event.target.value)}
                        className="bg-transparent font-mono text-micro uppercase tracking-[0.14em] text-night-ink-3 outline-none"
                      >
                        {snapshot.camera.devices.map((device) => (
                          <option key={device.deviceId} value={device.deviceId} className="text-ink">
                            {device.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </>
              ) : (
                <button
                  type="button"
                  onClick={onEnableCamera}
                  className={buttonStyles('accent', 'sm')}
                >
                  <Icon name="camera" size={12} />
                  {t('together.enableCamera')}
                </button>
              )}
              <button
                type="button"
                onClick={onCopyLink}
                className={`${buttonStyles('ghost-dark', 'sm')} md:hidden`}
              >
                <Icon name="share" size={12} />
                {t('together.copyLink')}
              </button>
            </div>

            {!self?.camera ? (
              <p className="mt-3 text-caption leading-relaxed text-night-ink-3">
                {t('together.needCamera')}
              </p>
            ) : null}
            {snapshot.camera.errorKey ? (
              <p className="mt-2 text-caption leading-relaxed text-accent-lift">
                {t(snapshot.camera.errorKey)}
              </p>
            ) : null}
          </section>

          <aside className="flex flex-col gap-4">
            {snapshot.host ? (
              <div className="rounded-md border border-line-night bg-night-2 p-4">
                <p className="label-sm mb-2.5 text-night-ink-3">{t('together.mode')}</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['panels', 'studio'] as const).map((mode) => {
                    const active = snapshot.mode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onMode(mode)}
                        className={[
                          'rounded-sm border px-2 py-2 text-label font-medium transition-colors',
                          active
                            ? 'border-accent-lift bg-accent-lift text-ink'
                            : 'border-line-night text-night-ink-3 hover:border-line-night-strong hover:text-night-ink',
                        ].join(' ')}
                      >
                        {mode === 'panels' ? t('together.modePanels') : t('together.modeStudio')}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2.5 text-label leading-snug text-night-ink-3">
                  {snapshot.mode === 'studio'
                    ? t('together.modeHintStudio')
                    : t('together.modeHintPanels')}
                </p>
                {snapshot.mode === 'studio' ? (
                  <p
                    className={[
                      'mt-1.5 text-label leading-snug',
                      snapshot.studioStatus === 'unavailable'
                        ? 'text-accent-lift'
                        : 'text-night-ink-3',
                    ].join(' ')}
                    role={snapshot.studioStatus === 'unavailable' ? 'alert' : undefined}
                  >
                    {snapshot.studioStatus === 'loading'
                      ? t('together.studioLoading')
                      : snapshot.studioStatus === 'ready'
                        ? t('together.studioReady')
                        : snapshot.studioStatus === 'unavailable'
                          ? t('together.studioUnsupported')
                          : t('together.studioDownload')}
                  </p>
                ) : null}

              </div>
            ) : null}

            {snapshot.host ? (
              <div className="rounded-md border border-line-night bg-night-2 p-4">
                {snapshot.mode === 'studio' ? (
                  <>
                    <p className="label-sm mb-2.5 text-night-ink-3">{t('together.scene')}</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {STUDIO_SCENES.map((scene) => {
                        const active = scene.id === snapshot.sceneId;
                        return (
                          <button
                            key={scene.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onScene(scene.id)}
                            className={[
                              'rounded-sm border px-2.5 py-2 text-left text-label font-medium transition-colors',
                              active
                                ? 'border-accent-lift bg-accent-lift/15 text-night-ink'
                                : 'border-line-night text-night-ink-3 hover:border-line-night-strong hover:text-night-ink',
                            ].join(' ')}
                          >
                            {t(SCENE_LABEL[scene.id] ?? 'together.sceneSeamless')}
                          </button>
                        );
                      })}
                    </div>

                    {/* Mức hiệu chỉnh ánh sáng: 0 là giữ nguyên màu từng máy,
                        nên người dùng thấy được chính xác hiệu chỉnh làm gì. */}
                    <label className="mt-4 block">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="label-sm text-night-ink-3">{t('together.harmonize')}</span>
                        <span className="font-mono text-micro text-night-ink-2">
                          {snapshot.harmonize}%
                        </span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={snapshot.harmonize}
                        aria-label={t('together.harmonize')}
                        onChange={(event) => onHarmonize(Number(event.target.value))}
                        className="mt-2 w-full"
                      />
                      <span className="mt-1.5 block text-label leading-snug text-night-ink-3">
                        {snapshot.harmonize === 0
                          ? t('together.harmonizeOff')
                          : t('together.harmonizeHint')}
                      </span>
                    </label>
                  </>
                ) : (
                  <>
                    <p className="label-sm mb-2.5 text-night-ink-3">{t('together.layout')}</p>
                    <div className="flex flex-col gap-1.5">
                      {GROUP_LAYOUTS.map((option) => {
                        const active = option.id === snapshot.layoutId;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onLayout(option.id)}
                            className={[
                              'flex items-center justify-between gap-3 rounded-sm border px-3 py-2 text-left transition-colors',
                              active
                                ? 'border-accent-lift bg-accent-lift/15 text-night-ink'
                                : 'border-line-night text-night-ink-3 hover:border-line-night-strong hover:text-night-ink',
                            ].join(' ')}
                          >
                            <span className="text-caption font-medium">
                              {t(LAYOUT_LABEL[option.id])}
                            </span>
                            <span
                              className={[
                                'font-mono text-micro uppercase tracking-[0.12em]',
                                active ? 'text-accent-lift' : 'text-night-ink-3',
                              ].join(' ')}
                            >
                              {option.shots > 1
                                ? t('together.shotStrip')
                                : t('together.shotOne')}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                <label className="mt-4 block">
                  <span className="label-sm text-night-ink-3">{t('studio.tabFilm')}</span>
                  <select
                    value={snapshot.filterId}
                    onChange={(event) => onFilter(event.target.value)}
                    className="mt-2 h-9 w-full rounded-sm border border-line-night bg-night px-2.5 text-caption text-night-ink outline-none focus:border-night-ink"
                  >
                    {FILM_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id} className="text-ink">
                        {presetName(locale, preset.id, preset.name)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : (
              <div className="rounded-md border border-line-night bg-night-2 p-4">
                <p className="label-sm text-night-ink-3">{t('together.layout')}</p>
                <p className="mt-1.5 text-sm text-night-ink">
                  {snapshot.mode === 'studio'
                    ? t('together.modeStudio')
                    : t(LAYOUT_LABEL[layout.id])}
                </p>
              </div>
            )}

            <div className="rounded-md border border-line-night bg-night-2 p-4">
              <button
                type="button"
                onClick={() => onReady(!snapshot.ready)}
                disabled={!self?.camera}
                aria-pressed={snapshot.ready}
                className={[
                  'flex h-11 w-full items-center justify-center gap-2 rounded-full border text-label font-medium transition-colors',
                  snapshot.ready
                    ? 'border-accent-lift bg-accent-lift text-ink'
                    : 'border-line-night-strong text-night-ink hover:border-night-ink',
                  !self?.camera ? 'cursor-not-allowed opacity-40' : '',
                ].join(' ')}
              >
                <Icon name={snapshot.ready ? 'check' : 'clock'} size={13} />
                {snapshot.ready ? t('together.ready') : t('together.notReady')}
              </button>
              <p className="mt-2 text-label leading-snug text-night-ink-3">
                {t('together.readyToggleHint')}
              </p>
              <button
                type="button"
                onClick={() => onConsent(!self?.consent)}
                disabled={!self?.camera}
                aria-pressed={Boolean(self?.consent)}
                className={[
                  'mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-full border text-label font-medium transition-colors',
                  self?.consent
                    ? 'border-sage-soft bg-sage-soft text-ink'
                    : 'border-line-night-strong text-night-ink-2 hover:border-night-ink',
                  !self?.camera ? 'cursor-not-allowed opacity-40' : '',
                ].join(' ')}
              >
                <Icon name={self?.consent ? 'check' : 'shield'} size={13} />
                {self?.consent ? t('together.consentGranted') : t('together.consentLabel')}
              </button>
              <p className="mt-2 text-label leading-snug text-night-ink-3">
                {t('together.consentHint')}
              </p>
            </div>

            {snapshot.host ? (
              <div className="rounded-md border border-line-night bg-night-2 p-4">
                <button
                  type="button"
                  onClick={onStart}
                  disabled={!everyoneReady || !everyoneConsented || capturing || framingBlocked}
                  className={`${buttonStyles('light', 'md')} w-full disabled:border disabled:border-line-night disabled:bg-transparent disabled:text-night-ink-3`}
                >
                  <Icon name="camera" size={14} />
                  {capturing ? t('together.capturing') : t('together.startCapture')}
                </button>
                <p className="mt-2 text-label leading-snug text-night-ink-3">
                  {!everyoneReady
                    ? t('together.needEveryone')
                    : !everyoneConsented
                      ? t('together.consentRequired')
                      : framingBlocked
                        ? t('together.blockedTitle')
                        : t('together.shotOne')}
                </p>
              </div>
            ) : (
              <div className="rounded-md border border-line-night bg-night-2 p-4">
                <p className="text-caption leading-relaxed text-night-ink-3">
                  {t('together.waitingHost')}
                </p>
              </div>
            )}

            {snapshot.error ? (
              <p
                role="alert"
                className="rounded-md border border-accent-lift/40 bg-accent-lift/10 px-3.5 py-2.5 text-caption leading-snug text-accent-lift"
              >
                {t(snapshot.error, snapshot.errorParams ?? undefined)}
              </p>
            ) : null}

            {snapshot.status === 'reconnecting' ? (
              <p className="rounded-md border border-line-night px-3.5 py-2.5 text-caption text-night-ink-3">
                {t('together.statusReconnecting')}
              </p>
            ) : null}

            <div className="flex items-start gap-2.5 rounded-md border border-line-night bg-night-2 p-4">
              <Icon name="shield" size={14} className="mt-0.5 shrink-0 text-night-ink-3" />
              <p className="text-label leading-relaxed text-night-ink-3">{t('together.privacyBody')}</p>
            </div>

            <p className="text-label leading-relaxed text-night-ink-3">
              {t('together.expiry', { minutes: 30 })}
            </p>
          </aside>
        </div>

        {inResult ? (
          <ResultPanel
            snapshot={snapshot}
            onDownload={onDownload}
            onShare={onShare}
            onSave={onSave}
            onRetake={onRetake}
            onRetry={onRetry}
          />
        ) : null}

        {capturing ? (
          <div className="fixed inset-0 z-40 grid place-items-center bg-night/85 backdrop-blur-[3px]">
            <div className="text-center" aria-live="assertive">
              {snapshot.phase === 'countdown' ? (
                <>
                  <p className="label-sm text-night-ink-3">{t('together.countdownTitle')}</p>
                  <p className="tabular mt-2 font-display text-[clamp(5rem,17vw,10rem)] leading-[0.85]">
                    {snapshot.countdown > 0 ? snapshot.countdown : '·'}
                  </p>
                  <p className="mt-3 font-mono text-label uppercase tracking-[0.22em] text-night-ink-3">
                    {t('together.frameCount', {
                      current: snapshot.shot + 1,
                      total: snapshot.total,
                    })}
                  </p>
                </>
              ) : null}

              {snapshot.phase === 'collecting' ? (
                <div className="flex flex-col items-center gap-4">
                  <Spinner />
                  <p className="label-sm text-night-ink-3">{t('together.collecting')}</p>
                  <p className="tabular font-mono text-label text-night-ink-3">
                    {snapshot.received}/{snapshot.expected}
                  </p>
                </div>
              ) : null}

              {snapshot.phase === 'composing' ? (
                <div className="flex flex-col items-center gap-4">
                  <Spinner />
                  <p className="label-sm text-night-ink-3">{t('together.composing')}</p>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
