import { AppError } from '../errors';
import { GROUP_PHOTO_TEMPLATE, groupPhotoSize } from '../together/layout';
import { birthday, duo, filmRoll, grid } from './definitions/grids';
import { christmasGrid, classicStrip, koreanFourCut, y2kStack } from './definitions/strips';
import { editorial, graduation, monoPortrait, polaroid, vintagePostcard } from './definitions/singles';
import type { Template } from './types';

/**
 * Thư viện template.
 *
 * Thứ tự ở đây cũng là thứ tự hiển thị trong UI. Mỗi mẫu phải khác nhau về
 * bố cục, không phải chỉ khác màu nền.
 */
export const TEMPLATES: readonly Template[] = [
  koreanFourCut,
  classicStrip,
  polaroid,
  filmRoll,
  editorial,
  duo,
  grid,
  monoPortrait,
  vintagePostcard,
  birthday,
  graduation,
  y2kStack,
  christmasGrid,
];

const TEMPLATE_MAP = new Map(TEMPLATES.map((t) => [t.id, t]));

/**
 * Khung ảnh ẩn dùng cho ảnh nhóm.
 *
 * Ảnh nhóm đã là một tấm ảnh hoàn chỉnh, nên khung của nó chỉ là một ô phủ kín
 * đúng tỉ lệ ảnh — không viền, không chữ. Nhờ vậy khi mở lại trong Studio, người
 * dùng vẫn thêm được chữ hoặc nhãn dán lên trên và xuất lại ở độ phân giải đầy
 * đủ, mà ảnh không bị đóng khung hai lần.
 *
 * Ba khung này cố tình **không** nằm trong `TEMPLATES`: chúng không phải lựa
 * chọn cho người dùng, chỉ là điểm đến khi mở một phiên ảnh nhóm.
 */
function groupPhotoTemplate(id: string, layoutId: string, name: string): Template {
  const { width, height } = groupPhotoSize(layoutId);
  return {
    id,
    name,
    category: 'editorial',
    description: 'A finished group photo, printed full bleed.',
    width,
    height,
    background: '#111111',
    printSize: null,
    layers: [{ kind: 'slot', index: 0, x: 0, y: 0, w: width, h: height, emptyColor: '#111111' }],
    tags: [],
  };
}

export const GROUP_PHOTO_TEMPLATES: readonly Template[] = [
  groupPhotoTemplate(GROUP_PHOTO_TEMPLATE.studio, 'studio', 'Group photo'),
  groupPhotoTemplate(GROUP_PHOTO_TEMPLATE.collage, 'collage', 'Group collage'),
  groupPhotoTemplate(GROUP_PHOTO_TEMPLATE.strip, 'strip', 'Group strip'),
];

for (const template of GROUP_PHOTO_TEMPLATES) TEMPLATE_MAP.set(template.id, template);

export const DEFAULT_TEMPLATE_ID = 'korean-four-cut';

export function getTemplate(id: string): Template {
  const found = TEMPLATE_MAP.get(id);
  if (found) return found;
  const fallback = TEMPLATE_MAP.get(DEFAULT_TEMPLATE_ID);
  if (!fallback) throw new AppError('error.templateMissing');
  return fallback;
}

export const isKnownTemplate = (id: string): boolean => TEMPLATE_MAP.has(id);

/** Danh sách category có ít nhất một template, giữ đúng thứ tự thư viện. */
export * from './types';
