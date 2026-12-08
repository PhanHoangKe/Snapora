/**
 * Âm thanh màn trập, tổng hợp bằng WebAudio.
 *
 * Không dùng tệp âm thanh bên ngoài: không phụ thuộc bản quyền, không thêm request,
 * và âm thanh phát ngay lập tức. AudioContext chỉ được tạo sau một hành động của
 * người dùng để tuân thủ chính sách autoplay.
 */

let audioContext: AudioContext | null = null;

type AudioContextConstructor = new () => AudioContext;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (audioContext) return audioContext;
  const ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
  if (!ctor) return null;
  audioContext = new ctor();
  return audioContext;
}

/** Gọi trong một sự kiện click/pointerdown để mở khoá audio. */
export function primeAudio(): void {
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();
}

export function playShutter(volume = 0.32): void {
  const ctx = getContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;

  // Tiếng "cạch" của gương lật: nhiễu trắng qua band-pass, tắt rất nhanh.
  const duration = 0.09;
  const frames = Math.floor(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i += 1) {
    const t = i / frames;
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2);
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const bandpass = ctx.createBiquadFilter();
  bandpass.type = 'bandpass';
  bandpass.frequency.value = 2600;
  bandpass.Q.value = 0.9;

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(volume, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  noise.connect(bandpass).connect(noiseGain).connect(ctx.destination);
  noise.start(now);
  noise.stop(now + duration);

  // Thân âm trầm ngắn phía sau.
  const body = ctx.createOscillator();
  body.type = 'triangle';
  body.frequency.setValueAtTime(320, now);
  body.frequency.exponentialRampToValueAtTime(140, now + 0.06);
  const bodyGain = ctx.createGain();
  bodyGain.gain.setValueAtTime(volume * 0.35, now);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
  body.connect(bodyGain).connect(ctx.destination);
  body.start(now);
  body.stop(now + 0.08);
}

export function playCountdownTick(volume = 0.12): void {
  const ctx = getContext();
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = 1180;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.08);
}

export function releaseAudio(): void {
  if (audioContext && audioContext.state !== 'closed') {
    void audioContext.close();
  }
  audioContext = null;
}
