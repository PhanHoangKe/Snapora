import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { TogetherPeer } from '../../core/together/room';
import { useI18n } from '../../i18n';
import { Icon } from '../../ui/icons';

interface PeerTileProps {
  peer: TogetherPeer;
  /** Khung hình của chính mình — do trang sở hữu để gắn camera vào. */
  localVideoRef?: RefObject<HTMLVideoElement | null>;
  /** Ẩn nhãn phụ khi lưới đông người. */
  dense?: boolean;
}

/**
 * Một ô người trong phòng.
 *
 * Tỉ lệ ô là 3:4 — đúng tỉ lệ sẽ được cắt khi ghép ảnh, nên người dùng thấy
 * trước chính xác khung hình của mình trong tấm ảnh cuối. `object-position`
 * cũng đặt ở 42% chiều cao để khớp với quy tắc cắt của bộ ghép ảnh.
 */
export function PeerTile({ peer, localVideoRef, dense = false }: PeerTileProps) {
  const { t } = useI18n();
  const remoteRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (peer.self) return;
    const element = remoteRef.current;
    if (!element) return;
    if (peer.stream) {
      if (element.srcObject !== peer.stream) {
        element.srcObject = peer.stream;
        void element.play().catch(() => undefined);
      }
    } else if (element.srcObject) {
      element.srcObject = null;
    }
  }, [peer.stream, peer.self]);

  const showVideo = peer.self ? peer.camera : Boolean(peer.stream) && peer.camera;

  return (
    <figure
      className="relative overflow-hidden rounded-sm border border-line-night bg-night-deep"
      style={{ aspectRatio: '3 / 4' }}
    >
      {peer.self ? (
        <video
          ref={localVideoRef}
          muted
          playsInline
          aria-label={t('together.selfView')}
          className="h-full w-full scale-x-[-1] object-cover"
          style={{ objectPosition: 'center 42%' }}
        />
      ) : (
        <video
          ref={remoteRef}
          muted
          playsInline
          aria-hidden="true"
          className="h-full w-full object-cover"
          style={{ objectPosition: 'center 42%' }}
        />
      )}

      {!showVideo ? (
        <div className="absolute inset-0 grid place-items-center gap-2 bg-night-deep text-center">
          <div>
            <Icon name="camera" size={20} className="mx-auto text-night-ink-3/50" />
            <p className="mt-2 px-3 font-mono text-micro uppercase tracking-[0.14em] text-night-ink-3">
              {t('together.cameraOff')}
            </p>
          </div>
        </div>
      ) : null}

      <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-night-deep/90 via-night-deep/45 to-transparent px-2.5 pb-2.5 pt-10">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-label font-medium text-night-ink">
            {peer.name}
            {peer.self ? ` · ${t('together.you')}` : ''}
          </span>
          {peer.host ? (
            <span className="shrink-0 rounded-full border border-accent-lift/50 px-1.5 py-px font-mono text-micro uppercase tracking-[0.12em] text-accent-lift">
              {t('together.hostBadge')}
            </span>
          ) : null}
        </span>
        {dense ? null : (
          <span
            className={[
              'shrink-0 font-mono text-micro uppercase tracking-[0.12em]',
              peer.ready && peer.camera ? 'text-accent-lift' : 'text-night-ink-3',
            ].join(' ')}
          >
            {peer.ready && peer.camera ? t('together.ready') : t('together.notReady')}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
