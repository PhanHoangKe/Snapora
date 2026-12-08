import type { MessageKey, TranslationParams } from '../i18n';

/**
 * Lỗi có mã dịch được.
 *
 * Tầng lõi không biết ngôn ngữ đang chọn, nên nó chỉ ném ra khoá dịch; tầng UI
 * quyết định hiển thị bằng ngôn ngữ nào. Nhờ vậy không có chuỗi tiếng Anh nào
 * bị đóng băng trong lỗi và thông báo luôn đổi theo ngôn ngữ đang chọn.
 */
export class AppError extends Error {
  readonly code: MessageKey;
  readonly params?: TranslationParams;

  constructor(code: MessageKey, params?: TranslationParams) {
    super(code);
    this.name = 'AppError';
    this.code = code;
    this.params = params;
  }
}

export interface DescribedError {
  code: MessageKey;
  params?: TranslationParams;
}

/** Quy đổi một lỗi bất kỳ thành khoá dịch. */
export function describeError(error: unknown): DescribedError {
  if (error instanceof AppError) return { code: error.code, params: error.params };
  return { code: 'error.unknown' };
}
