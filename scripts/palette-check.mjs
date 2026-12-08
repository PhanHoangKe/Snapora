// Kiểm tra tương phản WCAG cho bảng màu Snapora.
// Chạy: node scripts/palette-check.mjs
const hex = (h) => {
  const s = h.replace('#', '');
  const v = s.length === 3 ? s.split('').map((c) => c + c).join('') : s;
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
};
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (h) => {
  const [r, g, b] = hex(h).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

// Bảng màu thật trong src/styles/theme.css. Nếu token đổi, đổi ở đây rồi chạy lại.
const C = {
  paper: '#FBF6EE',
  card: '#FFFCF7',
  sand: '#F3E9DC',
  sandDeep: '#EADCCC',
  ink: '#342C28',
  ink2: '#5C4B42',
  ink3: '#715D52',
  accent: '#A85255',
  accentHover: '#8E4245',
  accentInk: '#FFF8F4',
  accentSoft: '#F6DEDA',
  accentLift: '#F2A9A4',
  rose: '#F2D3D6',
  lilac: '#E8E0F2',
  peach: '#F8DDCE',
  butter: '#F6E8C8',
  sage: '#4E6047',
  sageSoft: '#DFE9D7',
  night: '#2A2320',
  night2: '#352C28',
  night3: '#433833',
  nightInk: '#FBF3E9',
  nightInk2: '#D8C8BA',
  nightInk3: '#B8A596',
};

const pairs = [
  ['ink trên paper', C.ink, C.paper, 4.5],
  ['ink trên card', C.ink, C.card, 4.5],
  ['ink2 trên paper', C.ink2, C.paper, 4.5],
  ['ink2 trên card', C.ink2, C.card, 4.5],
  ['ink3 trên paper', C.ink3, C.paper, 4.5],
  ['ink3 trên card', C.ink3, C.card, 4.5],
  ['ink3 trên sand', C.ink3, C.sand, 4.5],
  ['ink2 trên sand', C.ink2, C.sand, 4.5],
  ['ink3 trên sandDeep', C.ink3, C.sandDeep, 4.5],
  ['ink2 trên sandDeep', C.ink2, C.sandDeep, 4.5],
  ['accent trên paper', C.accent, C.paper, 4.5],
  ['accent trên card', C.accent, C.card, 4.5],
  ['accentHover trên accentSoft', C.accentHover, C.accentSoft, 4.5],
  ['accentInk trên accent', C.accentInk, C.accent, 4.5],
  ['accentInk trên accentHover', C.accentInk, C.accentHover, 4.5],
  ['ink trên accentSoft', C.ink, C.accentSoft, 4.5],
  ['ink trên rose', C.ink, C.rose, 4.5],
  ['ink trên lilac', C.ink, C.lilac, 4.5],
  ['ink trên peach', C.ink, C.peach, 4.5],
  ['ink trên butter', C.ink, C.butter, 4.5],
  ['ink trên sageSoft', C.ink, C.sageSoft, 4.5],
  ['ink2 trên rose', C.ink2, C.rose, 4.5],
  ['ink2 trên lilac', C.ink2, C.lilac, 4.5],
  ['ink2 trên peach', C.ink2, C.peach, 4.5],
  ['ink2 trên butter', C.ink2, C.butter, 4.5],
  ['sage trên paper', C.sage, C.paper, 4.5],
  ['sage trên sageSoft', C.sage, C.sageSoft, 4.5],
  ['nightInk trên night', C.nightInk, C.night, 4.5],
  ['nightInk trên night2', C.nightInk, C.night2, 4.5],
  ['nightInk trên night3', C.nightInk, C.night3, 4.5],
  ['nightInk2 trên night', C.nightInk2, C.night, 4.5],
  ['nightInk2 trên night2', C.nightInk2, C.night2, 4.5],
  ['nightInk3 trên night', C.nightInk3, C.night, 4.5],
  ['nightInk3 trên night2', C.nightInk3, C.night2, 4.5],
  ['nightInk3 trên night3', C.nightInk3, C.night3, 4.5],
  ['accentLift trên night', C.accentLift, C.night, 4.5],
  ['accentLift trên night2', C.accentLift, C.night2, 4.5],
  ['night trên accentLift', C.night, C.accentLift, 4.5],
  ['accentInk trên accent (nền tối)', C.accentInk, C.accent, 4.5],
];

let failed = 0;
for (const [label, fg, bg, min] of pairs) {
  const r = ratio(fg, bg);
  const ok = r >= min;
  if (!ok) failed++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${r.toFixed(2).padStart(5)}:1  (min ${min})  ${label}  ${fg} / ${bg}`);
}
console.log(failed === 0 ? '\nTất cả cặp màu đạt ngưỡng.' : `\n${failed} cặp màu chưa đạt.`);
if (failed > 0) process.exitCode = 1;
