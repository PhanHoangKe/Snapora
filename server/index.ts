import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import { RoomRegistry, toPeerInfo } from './rooms.ts';
import type { PeerSocket } from './rooms.ts';
import { sanitizeHarmonize, sanitizeSeat } from '../shared/protocol.ts';
import type {
  ClientMessage,
  ServerMessage,
  TogetherErrorCode,
} from '../shared/protocol.ts';

/**
 * Máy chủ Snapora.
 *
 * Một tiến trình duy nhất làm ba việc: phục vụ ứng dụng (Vite ở chế độ phát
 * triển, tệp tĩnh ở chế độ production), chuyển tiếp tín hiệu WebRTC, và điều
 * phối phòng chụp nhóm.
 *
 * Máy chủ này cố tình *không* thấy nội dung hình ảnh: video đi trực tiếp giữa
 * các trình duyệt qua WebRTC, ảnh chụp cũng đi qua DataChannel. Giới hạn
 * `maxPayload` 64 KB còn bảo đảm không thể lén đẩy ảnh qua đường tín hiệu.
 */

/** Đọc giá trị của một cờ dòng lệnh: `--port 4173` hoặc `--port=4173`. */
function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index >= 0) return process.argv[index + 1];
  const inline = process.argv.find((arg) => arg.startsWith(`${flag}=`));
  return inline ? inline.slice(flag.length + 1) : undefined;
}

const PRODUCTION = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');

/**
 * Cổng mặc định khi không ai chỉ định.
 *
 * Bản chạy thật dùng 3000 — đây là cổng mà mọi nền tảng triển khai (kể cả
 * sandbox của công cụ publish) chờ để kiểm tra service đã sống chưa. Trước đây
 * mặc định là 5173 cho cả hai chế độ, nên khi biến `PORT` không được bơm vào
 * tiến trình, server nghe ở 5173 còn bộ kiểm tra dò 3000 và báo "không phản
 * hồi" dù tiến trình vẫn khoẻ. Chế độ dev giữ 5173 như cũ.
 */
const PORT = Number(argValue('--port') ?? process.env.PORT ?? (PRODUCTION ? 3000 : 5173));
const HOST = argValue('--host') ?? process.env.HOST ?? '0.0.0.0';
const DIST = resolve(process.cwd(), 'dist');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.tflite': 'application/octet-stream',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Không xin micro: sản phẩm không dùng micro. Camera chỉ cho chính origin.
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
};

const CSP = [
  "default-src 'self'",
  // `wasm-unsafe-eval` chỉ cho phép biên dịch WebAssembly — không mở đường cho
  // `eval` của JavaScript. Cần cho mô hình tách nền chạy tại máy.
  "script-src 'self' 'wasm-unsafe-eval'",
  // React gắn style trực tiếp vào thuộc tính nên cần cho phép inline style.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self' ws: wss:",
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

type ViteDevServer = Awaited<ReturnType<typeof import('vite').createServer>>;

let vite: ViteDevServer | null = null;

const registry = new RoomRegistry();
const sessions = new WeakMap<WebSocket, { roomId: string; peerId: string }>();

// ------------------------------------------------------------------ HTTP

/**
 * Danh sách ICE server, lấy từ biến môi trường.
 *
 * `TURN_URL` nhận nhiều URL cách nhau bằng dấu phẩy. Không có TURN thì vẫn chạy
 * được trong LAN và trên nhiều mạng nhà, nhưng sẽ hỏng với NAT đối xứng.
 */
interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

function iceServers(): IceServerConfig[] {
  const servers: IceServerConfig[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];

  const turnUrls = (process.env.TURN_URL ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  if (turnUrls.length > 0) {
    servers.push({
      urls: turnUrls,
      username: process.env.TURN_USERNAME ?? '',
      credential: process.env.TURN_CREDENTIAL ?? '',
    });
  }

  return servers;
}

async function serveStatic(pathname: string, method: string): Promise<Response> {
  const requested = pathname === '/' ? '/index.html' : pathname;
  const safe = normalize(requested).replace(/^(\.\.[/\\])+/, '');
  const filePath = join(DIST, safe);
  if (!filePath.startsWith(DIST)) return new Response('Forbidden', { status: 403 });

  try {
    const body = await readFile(filePath);
    const ext = extname(filePath).toLowerCase();
    const immutable = filePath.includes(`${join(DIST, 'assets')}`) || ext === '.woff2';
    return new Response(method === 'HEAD' ? null : body, {
      status: 200,
      headers: {
        'Content-Type': MIME[ext] ?? 'application/octet-stream',
        'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      },
    });
  } catch {
    // SPA fallback: mọi đường dẫn không phải tệp đều trả index.html.
    if (extname(filePath)) return new Response('Not found', { status: 404 });
    try {
      const html = await readFile(join(DIST, 'index.html'));
      return new Response(method === 'HEAD' ? null : html, {
        status: 200,
        headers: { 'Content-Type': MIME['.html'] as string, 'Cache-Control': 'no-cache' },
      });
    } catch {
      return new Response('Build the app first: npm run build', { status: 503 });
    }
  }
}

const httpServer = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: registry.size }));
    return;
  }

  /**
   * Cấu hình ICE lúc chạy.
   *
   * STUN công khai chỉ đủ cho hai máy nhìn thấy nhau. Hai máy sau NAT đối xứng
   * cần TURN chuyển tiếp — thứ không thể nhúng vào bản build vì phụ thuộc hạ
   * tầng triển khai. Trả về qua HTTP để thêm TURN chỉ cần đặt biến môi trường
   * và khởi động lại, không phải build lại ứng dụng.
   */
  if (url.pathname === '/rtc-config') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ iceServers: iceServers() }));
    return;
  }

  // Chế độ phát triển: Vite xử lý toàn bộ giao diện, kèm HMR trên cùng cổng.
  if (!PRODUCTION && vite) {
    res.setHeader('Permissions-Policy', SECURITY_HEADERS['Permissions-Policy'] as string);
    vite.middlewares(req, res, () => {
      res.statusCode = 404;
      res.end('Not found');
    });
    return;
  }

  const response = await serveStatic(url.pathname, req.method ?? 'GET');
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  res.setHeader('Content-Security-Policy', CSP);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  const buffer = await response.arrayBuffer();
  res.end(Buffer.from(buffer));
});

// ------------------------------------------------------------------ WebSocket

const wss = new WebSocketServer({ server: httpServer, path: '/rtc', maxPayload: 64 * 1024 });

function send(socket: WebSocket, message: ServerMessage): void {
  if (socket.readyState !== socket.OPEN) return;
  socket.send(JSON.stringify(message));
}

/**
 * Một adapter cho mỗi socket, không phải một adapter mỗi tin nhắn.
 *
 * Danh tính của adapter là thứ duy nhất cho biết "socket này còn là kết nối
 * hiện tại của người đó hay đã bị thay bằng kết nối mới sau khi resume". Nếu
 * tạo mới mỗi lần thì phép so sánh đó luôn sai và người vừa kết nối lại sẽ bị
 * đánh dấu mất kết nối ngay lập tức.
 */
const adapters = new WeakMap<WebSocket, PeerSocket>();

function socketAdapter(socket: WebSocket): PeerSocket {
  let adapter = adapters.get(socket);
  if (!adapter) {
    adapter = {
      send: (message) => send(socket, message),
      close: () => socket.close(),
    };
    adapters.set(socket, adapter);
  }
  return adapter;
}

function reject(socket: WebSocket, code: TogetherErrorCode): void {
  send(socket, { type: 'error', code });
}

function isString(value: unknown, max = 512): value is string {
  return typeof value === 'string' && value.length <= max;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Đếm tin nhắn để chặn một kết nối spam tín hiệu. */
const budgets = new WeakMap<WebSocket, { count: number; since: number }>();

function withinBudget(socket: WebSocket): boolean {
  const now = Date.now();
  const entry = budgets.get(socket) ?? { count: 0, since: now };
  if (now - entry.since > 1000) {
    entry.count = 0;
    entry.since = now;
  }
  entry.count += 1;
  budgets.set(socket, entry);
  return entry.count <= 80;
}

/**
 * Giới hạn số lần thử vào phòng theo địa chỉ IP.
 *
 * Mã phòng chỉ có 8 ký tự trên bảng 32 ký tự, tức khoảng 40 bit — đủ để đoán mò
 * là vô vọng *nếu* mỗi lần đoán đều bị đếm. Không có bộ đếm này, kẻ tấn công mở
 * nhiều kết nối song song và dò mã theo tốc độ mạng.
 *
 * Cửa sổ 60 giây, tối đa 15 lần. Chỉ áp dụng cho create/join/resume — không ảnh
 * hưởng tới ping hay tín hiệu WebRTC của người đang ở trong phòng.
 */
const JOIN_WINDOW_MS = 60_000;
const JOIN_ATTEMPT_LIMIT = 15;
const joinAttempts = new Map<string, { count: number; since: number }>();

function withinJoinLimit(ip: string): boolean {
  const now = Date.now();
  const entry = joinAttempts.get(ip);
  if (!entry || now - entry.since > JOIN_WINDOW_MS) {
    joinAttempts.set(ip, { count: 1, since: now });
    return true;
  }
  entry.count += 1;
  return entry.count <= JOIN_ATTEMPT_LIMIT;
}

/** Dọn bộ đếm IP để Map không phình theo thời gian. */
function pruneJoinAttempts(now = Date.now()): void {
  for (const [ip, entry] of joinAttempts) {
    if (now - entry.since > JOIN_WINDOW_MS) joinAttempts.delete(ip);
  }
}

function parseMessage(raw: string): ClientMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const type = (value as { type?: unknown }).type;
  return typeof type === 'string' ? (value as ClientMessage) : null;
}

function handleCreate(socket: WebSocket, message: Extract<ClientMessage, { type: 'create' }>): void {
  const result = registry.create(isString(message.name, 64) ? message.name : '', socketAdapter(socket));
  if (!result.ok) {
    reject(socket, result.code);
    return;
  }
  sessions.set(socket, { roomId: result.room.id, peerId: result.peer.id });
  send(socket, {
    type: 'welcome',
    selfId: result.peer.id,
    roomId: result.room.id,
    token: result.peer.token,
    host: true,
    peers: registry.peers(result.room),
    seats: registry.seatMap(result.room),
    serverTime: Date.now(),
    resumed: false,
  });
}

function handleJoin(socket: WebSocket, message: Extract<ClientMessage, { type: 'join' }>): void {
  const result = registry.join(
    isString(message.roomId, 64) ? message.roomId : '',
    isString(message.name, 64) ? message.name : '',
    socketAdapter(socket),
  );
  if (!result.ok) {
    reject(socket, result.code);
    return;
  }
  sessions.set(socket, { roomId: result.room.id, peerId: result.peer.id });
  send(socket, {
    type: 'welcome',
    selfId: result.peer.id,
    roomId: result.room.id,
    token: result.peer.token,
    host: false,
    peers: registry.peers(result.room),
    seats: registry.seatMap(result.room),
    serverTime: Date.now(),
    resumed: false,
  });
  registry.broadcast(
    result.room,
    { type: 'peer-joined', peer: toPeerInfo(result.peer) },
    result.peer.id,
  );
}

function handleResume(socket: WebSocket, message: Extract<ClientMessage, { type: 'resume' }>): void {
  const result = registry.resume(
    isString(message.roomId, 64) ? message.roomId : '',
    isString(message.peerId, 64) ? message.peerId : '',
    isString(message.token, 128) ? message.token : '',
    socketAdapter(socket),
  );
  if (!result.ok) {
    reject(socket, result.code);
    return;
  }
  sessions.set(socket, { roomId: result.room.id, peerId: result.peer.id });
  send(socket, {
    type: 'welcome',
    selfId: result.peer.id,
    roomId: result.room.id,
    token: result.peer.token,
    host: result.peer.host,
    peers: registry.peers(result.room),
    seats: registry.seatMap(result.room),
    serverTime: Date.now(),
    resumed: true,
  });
  registry.broadcast(result.room, { type: 'peers', peers: registry.peers(result.room) });
}

function handleSignal(socket: WebSocket, message: Extract<ClientMessage, { type: 'signal' }>): void {
  const session = sessions.get(socket);
  if (!session) return;
  const room = registry.get(session.roomId);
  if (!room) return;
  const target = room.peers.get(message.to);
  if (!target) return;
  registry.send(room, target.id, {
    type: 'signal',
    from: session.peerId,
    data: message.data,
  });
}

function handlePresence(
  socket: WebSocket,
  message: Extract<ClientMessage, { type: 'presence' }>,
): void {
  const session = sessions.get(socket);
  if (!session) return;
  const room = registry.setPresence(session.roomId, session.peerId, {
    camera: Boolean(message.camera),
    ready: Boolean(message.ready),
  });
  if (!room) return;
  registry.broadcast(room, { type: 'peers', peers: registry.peers(room) });
}

function handleCapture(
  socket: WebSocket,
  message: Extract<ClientMessage, { type: 'capture' }>,
): void {
  const session = sessions.get(socket);
  if (!session) return;
  const room = registry.get(session.roomId);
  if (!room) return;
  // Chỉ chủ phòng được phát lệnh chụp: một nguồn thời gian duy nhất.
  if (room.hostId !== session.peerId) {
    send(socket, { type: 'error', code: 'not-host' });
    return;
  }
  if (!isNumber(message.targetAt) || !isNumber(message.shot)) return;

  // Chủ phòng không được tự ý chụp khi ai đó chưa đồng ý chia sẻ khung hình.
  // Đây là kiểm tra ở máy chủ, không chỉ là nút bị vô hiệu hoá ở giao diện.
  const online = registry.peers(room);
  if (online.length < 2 || online.some((peer) => !peer.consent)) {
    send(socket, { type: 'error', code: 'consent-required' });
    return;
  }

  registry.broadcast(room, {
    type: 'capture',
    targetAt: message.targetAt,
    shot: message.shot,
    total: isNumber(message.total) ? message.total : 1,
    filter: isString(message.filter, 32) ? message.filter : 'portra',
    mode: message.mode === 'studio' ? 'studio' : 'panels',
    scene: isString(message.scene, 32) ? message.scene : 'seamless',
    layout: isString(message.layout, 32) ? message.layout : 'studio',
    harmonize: sanitizeHarmonize(message.harmonize),
    capturedAt: isNumber(message.capturedAt) ? message.capturedAt : message.targetAt,
    from: session.peerId,
  });
}

/**
 * Đồng ý chia sẻ khung hình. Máy chủ chỉ chuyển trạng thái — không biết nội
 * dung ảnh, và từ chối nếu người gửi không phải thành viên đang online.
 */
function handleConsent(socket: WebSocket, message: Extract<ClientMessage, { type: 'consent' }>): void {
  const session = sessions.get(socket);
  if (!session) return;
  const room = registry.setConsent(session.roomId, session.peerId, message.value === true);
  if (!room) return;
  registry.broadcast(room, { type: 'peers', peers: registry.peers(room) });
}

/**
 * Chuyển tiếp bằng chứng đối chiếu ảnh.
 *
 * Ngoài hash điểm ảnh, gói còn mang số người, số ô, số khung thiếu/phục hồi,
 * bố cục và mốc thời gian. Nhờ vậy giao diện không thể coi "hash trùng" là đủ:
 * nếu một người thiếu khung nhưng mọi máy cùng thiếu, hash vẫn trùng mà ảnh vẫn
 * chưa trọn vẹn.
 */
function handleVerification(
  socket: WebSocket,
  message: Extract<ClientMessage, { type: 'verification' }>,
): void {
  const session = sessions.get(socket);
  if (!session) return;
  const room = registry.get(session.roomId);
  if (!room) return;
  const peer = room.peers.get(session.peerId);
  if (!peer) return;
  if (
    !isString(message.hash, 64) ||
    !isString(message.participants, 64) ||
    !isNumber(message.participantsCount) ||
    !isNumber(message.slots) ||
    !isNumber(message.missing) ||
    !isNumber(message.recovered) ||
    !isString(message.layout, 32) ||
    (message.mode !== 'panels' && message.mode !== 'studio') ||
    !isNumber(message.date)
  ) {
    return;
  }
  registry.broadcast(room, {
    type: 'verification',
    from: session.peerId,
    name: peer.name,
    hash: message.hash,
    participants: message.participants,
    participantsCount: message.participantsCount,
    slots: message.slots,
    missing: message.missing,
    recovered: message.recovered,
    layout: message.layout,
    mode: message.mode,
    date: message.date,
  });
}

/**
 * Ghi nhận chỗ đứng mới và phát cho cả phòng.
 *
 * Ai cũng chỉnh được chỗ của mình; chủ phòng chỉnh được chỗ của mọi người.
 * Giá trị được chuẩn hoá ở đây chứ không tin máy khách: một toạ độ `NaN` hay
 * vô cực sẽ làm phép vẽ của **mọi** máy trong phòng sinh ra ảnh trắng.
 */
function handleArrange(socket: WebSocket, message: Extract<ClientMessage, { type: 'arrange' }>): void {
  const session = sessions.get(socket);
  if (!session) return;
  const room = registry.get(session.roomId);
  if (!room) return;
  if (!isString(message.target, 64)) return;
  if (!room.peers.has(message.target)) return;
  // Chỉ chính người đó hoặc chủ phòng mới được đổi chỗ.
  if (message.target !== session.peerId && room.hostId !== session.peerId) {
    send(socket, { type: 'error', code: 'not-host' });
    return;
  }

  const seat = message.seat === null ? null : sanitizeSeat(message.seat);
  // `seat` có giá trị nhưng không hợp lệ: bỏ qua thay vì ghi rác vào phòng.
  if (message.seat !== null && !seat) return;

  const updated = registry.setSeat(room.id, message.target, seat);
  if (!updated) return;
  registry.broadcast(updated, {
    type: 'arrange',
    from: session.peerId,
    target: message.target,
    seat,
  });
}

/**
 * Công bố thiết lập của phòng: cách ghép, bối cảnh, bố cục.
 *
 * Có tin nhắn này để người không phải chủ phòng **tải mô hình tách nền ngay khi
 * chủ phòng chọn studio**, thay vì đợi tới lúc bấm chụp — lúc đó 15 MB sẽ biến
 * thành màn hình "đang ghép ảnh" treo nhiều giây. Nó cũng là cách người khác
 * thấy đúng bố cục chủ phòng đã chọn, thay vì giữ bố cục mặc định của mình.
 */
function handleSetup(socket: WebSocket, message: Extract<ClientMessage, { type: 'setup' }>): void {
  const session = sessions.get(socket);
  if (!session) return;
  const room = registry.get(session.roomId);
  if (!room) return;
  if (room.hostId !== session.peerId) return;
  registry.broadcast(room, {
    type: 'setup',
    from: session.peerId,
    mode: message.mode === 'studio' ? 'studio' : 'panels',
    scene: isString(message.scene, 32) ? message.scene : 'seamless',
    layout: isString(message.layout, 32) ? message.layout : 'studio',
    harmonize: sanitizeHarmonize(message.harmonize),
  });
}

function handleMessage(socket: WebSocket, message: ClientMessage, ip: string): void {
  if (!withinBudget(socket)) return;

  // Chỉ ba loại tin nhắn này mở khoá được một phòng, nên chỉ chúng bị đếm.
  if (message.type === 'create' || message.type === 'join' || message.type === 'resume') {
    if (!withinJoinLimit(ip)) {
      reject(socket, 'server-error');
      return;
    }
  }

  switch (message.type) {
    case 'create':
      handleCreate(socket, message);
      break;
    case 'join':
      handleJoin(socket, message);
      break;
    case 'resume':
      handleResume(socket, message);
      break;
    case 'signal':
      handleSignal(socket, message);
      break;
    case 'presence':
      handlePresence(socket, message);
      break;
    case 'capture':
      handleCapture(socket, message);
      break;
    case 'consent':
      handleConsent(socket, message);
      break;
    case 'verification':
      handleVerification(socket, message);
      break;
    case 'arrange':
      handleArrange(socket, message);
      break;
    case 'setup':
      handleSetup(socket, message);
      break;
    case 'ping':
      if (!isNumber(message.id) || !isNumber(message.t0)) return;
      send(socket, {
        type: 'pong',
        id: message.id,
        t0: message.t0,
        serverTime: Date.now(),
      });
      break;
    default:
      break;
  }
}

wss.on('connection', (socket, request) => {
  const ip = request.socket.remoteAddress ?? 'unknown';

  socket.on('message', (raw) => {
    const message = parseMessage(raw.toString());
    if (!message) return;
    try {
      handleMessage(socket, message, ip);
    } catch {
      send(socket, { type: 'error', code: 'server-error' });
    }
  });

  socket.on('close', () => {
    const session = sessions.get(socket);
    if (!session) return;
    const room = registry.get(session.roomId);
    // Socket cũ đóng lại sau khi người này đã resume bằng socket mới: họ vẫn
    // đang online, không được đánh dấu mất kết nối.
    if (room && room.peers.get(session.peerId)?.socket !== socketAdapter(socket)) return;

    // Giữ chỗ trong một khoảng ngắn thay vì xoá ngay — nếu không, `resume`
    // không bao giờ thành công và mọi lần rớt mạng đều mất chỗ.
    const still = registry.markOffline(session.roomId, session.peerId);
    if (!still) return;
    registry.broadcast(still, { type: 'peer-left', peerId: session.peerId });
    registry.broadcast(still, { type: 'peers', peers: registry.peers(still) });
  });

  socket.on('error', () => {
    // Lỗi mạng: sự kiện close sẽ dọn trạng thái.
  });
});

// Dọn phòng hết hạn và thu hồi chỗ giữ quá lâu. Nhịp 20 giây để thời gian giữ
// chỗ thực tế bám sát `RESUME_GRACE_MS` thay vì trễ tới cả phút.
const sweeper = setInterval(() => {
  registry.sweep();
  pruneJoinAttempts();
}, 20_000);
sweeper.unref();

// ------------------------------------------------------------------ boot

if (!PRODUCTION) {
  const { createServer: createViteServer } = await import('vite');
  vite = await createViteServer({
    server: { middlewareMode: true, hmr: { server: httpServer } },
    appType: 'spa',
  });
}

// Bind hỏng (cổng bận, thiếu quyền) phải ồn ào — im lặng ở đây từng làm một
// lần triển khai thất bại mà log không nói gì.
httpServer.on('error', (error) => {
  console.error(`Không mở được cổng ${HOST}:${PORT} — ${(error as Error).message}`);
  process.exit(1);
});

httpServer.listen(PORT, HOST, () => {
  const label = PRODUCTION ? 'production build' : 'dev + HMR';
  console.log(`Snapora running on http://localhost:${PORT} (${label})`);
  console.log(`  nghe trên ${HOST}:${PORT}`);
  console.log('Room signalling available at /rtc');
});

function shutdown(): void {
  clearInterval(sweeper);
  wss.close();
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
