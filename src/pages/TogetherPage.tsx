import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { downloadBlob, shareBlob } from '../core/export/encode';
import { TogetherRoom } from '../core/together/room';
import type { GroupLayoutId } from '../core/together/layout';
import { normalizeRoomCode } from '../../shared/protocol.ts';
import { useI18n, usePageMeta } from '../i18n';
import type { Locale } from '../i18n';
import { buttonStyles } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { useToast } from '../ui/Toast';
import { RoomView } from './together/RoomView';
import { TogetherEntry } from './together/TogetherEntry';

/**
 * Phòng chụp nhóm sống ngoài vòng đời của trang.
 *
 * Nếu mỗi lần ghé trang Kỷ niệm rồi quay lại mà phòng bị dựng lại, người dùng sẽ
 * mất chỗ trong phòng chỉ vì một cú bấm nhầm. Giữ một thực thể duy nhất cho cả
 * phiên trình duyệt là cách rẻ nhất để tránh chuyện đó.
 */
let sharedRoom: TogetherRoom | null = null;

function roomFor(locale: Locale): TogetherRoom {
  if (!sharedRoom) sharedRoom = new TogetherRoom(locale);
  return sharedRoom;
}

export function TogetherPage() {
  const { t, locale } = useI18n();
  usePageMeta('together.eyebrow', 'together.lead');
  const params = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const toast = useToast();

  const room = useMemo(() => roomFor(locale), [locale]);
  const snapshot = useSyncExternalStore(room.subscribe, room.getSnapshot, room.getSnapshot);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastEvent = useRef(0);
  const [leaveOpen, setLeaveOpen] = useState(false);

  const hasRoom = Boolean(snapshot.roomId);

  useEffect(() => {
    room.setLocale(locale);
  }, [room, locale]);

  useEffect(() => {
    room.connect();
  }, [room]);

  // Khung hình của mình chỉ tồn tại khi đã vào phòng; gắn lại mỗi lần nó xuất hiện.
  useEffect(() => {
    if (!hasRoom) return;
    room.attachVideo(videoRef.current);
    return () => room.attachVideo(null);
  }, [room, hasRoom]);

  // Đưa mã phòng lên URL để liên kết có thể chia sẻ và tải lại trang vẫn đúng chỗ.
  useEffect(() => {
    if (!snapshot.code) return;
    if (params.code === snapshot.code) return;
    navigate(`/together/${snapshot.code}`, { replace: true });
  }, [snapshot.code, params.code, navigate]);

  useEffect(() => {
    const event = snapshot.event;
    if (!event || event.id === lastEvent.current) return;
    lastEvent.current = event.id;
    if (event.kind === 'joined') toast.notify(t('together.memberJoined', { name: event.name }));
    else if (event.kind === 'left' || event.kind === 'host-left')
      toast.notify(t('together.memberLeft', { name: event.name }));
    else if (event.kind === 'rejoined') toast.notify(t('together.rejoined'));
    else if (event.kind === 'closed') toast.notifyError(t('together.kicked'));
  }, [snapshot.event, t, toast]);

  const inviteLink = snapshot.code
    ? `${window.location.origin}/together/${snapshot.code}`
    : window.location.href;

  const handleCopyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      toast.notify(t('together.linkCopied'));
    } catch {
      toast.notifyError(t('together.copyFailed'));
    }
  }, [inviteLink, t, toast]);

  const fileName = `snapora-together-${normalizeRoomCode(snapshot.code ?? 'room').toLowerCase()}.jpg`;

  const handleDownload = useCallback(() => {
    const blob = snapshot.resultBlob;
    if (!blob) return;
    downloadBlob(blob, fileName);
  }, [snapshot.resultBlob, fileName]);

  const handleShare = useCallback(async () => {
    const blob = snapshot.resultBlob;
    if (!blob) return;
    const outcome = await shareBlob(blob, fileName, t('together.resultTitle'), t('together.resultBody'));
    if (outcome === 'unsupported') downloadBlob(blob, fileName);
  }, [snapshot.resultBlob, fileName, t]);

  const handleSave = useCallback(async () => {
    const ok = await room.saveToMemories();
    if (ok) toast.notify(t('together.saved'));
  }, [room, t, toast]);

  const handleLeave = useCallback(() => {
    room.leave();
    setLeaveOpen(false);
    navigate('/together');
  }, [room, navigate]);

  if (!hasRoom) {
    return (
      <TogetherEntry
        busy={snapshot.busy}
        error={snapshot.error}
        errorParams={snapshot.errorParams}
        status={snapshot.status}
        initialCode={params.code ? normalizeRoomCode(params.code) : ''}
        onCreate={(name) => room.createRoom(name)}
        onJoin={(code, name) => room.joinRoom(code, name)}
        onRetry={() => room.connect()}
      />
    );
  }

  return (
    <>
      <RoomView
        snapshot={snapshot}
        localVideoRef={videoRef}
        onLeave={() => setLeaveOpen(true)}
        onCopyLink={() => void handleCopyLink()}
        onReady={(value) => room.setReady(value)}
        onConsent={(value) => room.setConsent(value)}
        onLayout={(id: GroupLayoutId) => room.setLayout(id)}
        onMode={(mode) => room.setMode(mode)}
        onScene={(id) => room.setScene(id)}
        onHarmonize={(value) => room.setHarmonize(value)}
        onSeat={(targetId, seat) => room.setSeat(targetId, seat)}
        onFilter={(id) => room.setFilter(id)}
        onStart={() => void room.startCapture()}
        onEnableCamera={() => void room.startCamera()}
        onSwitchCamera={(deviceId) => void room.switchCamera(deviceId)}
        onDownload={handleDownload}
        onShare={() => void handleShare()}
        onSave={() => void handleSave()}
        onRetake={() => room.retake()}
        onRetry={() => room.retake()}
      />

      <Dialog
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        tone="dark"
        title={t('together.leaveTitle')}
        description={t('together.leaveBody')}
        width="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setLeaveOpen(false)}
              className={buttonStyles('ghost-dark', 'sm')}
            >
              {t('common.cancel')}
            </button>
            <button type="button" onClick={handleLeave} className={buttonStyles('accent', 'sm')}>
              {t('together.leave')}
            </button>
          </>
        }
      />
    </>
  );
}
