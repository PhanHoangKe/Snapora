import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'light' | 'accent' | 'ghost' | 'ghost-dark' | 'quiet';
export type ButtonSize = 'sm' | 'md' | 'lg';

/*
 * Nút là "viên kẹo giấy": chữ sans chắc, bo tròn hoàn toàn, viền 1px.
 * `primary` là mực đậm (điềm tĩnh), `accent` là hồng phấn khô (hành động lớn nhất
 * trên trang). Không dùng chữ mono in hoa — đó là giọng của phần mềm, không phải
 * của một buồng chụp ảnh.
 */
const BASE =
  'inline-flex items-center justify-center gap-2 rounded-full border font-sans font-medium tracking-[0.01em] transition-[background-color,color,border-color,transform,box-shadow] duration-200 disabled:cursor-not-allowed disabled:opacity-40 select-none whitespace-nowrap active:translate-y-px';

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-ink text-paper border-ink hover:bg-accent-hover hover:border-accent-hover hover:text-accent-ink',
  light:
    'bg-card text-ink border-line shadow-hairline hover:border-ink hover:bg-paper',
  accent:
    'bg-accent text-accent-ink border-accent hover:bg-accent-hover hover:border-accent-hover',
  ghost:
    'bg-transparent text-ink border-line-strong hover:border-ink hover:bg-ink hover:text-paper',
  'ghost-dark':
    'bg-transparent text-night-ink border-line-night-strong hover:border-night-ink hover:bg-night-ink hover:text-ink',
  quiet: 'bg-transparent text-current border-transparent hover:opacity-60',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 px-4 text-caption',
  md: 'h-11 px-5 text-sm',
  lg: 'h-[3.25rem] px-7 text-base',
};

export function buttonStyles(variant: ButtonVariant = 'primary', size: ButtonSize = 'md'): string {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]}`;
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  iconAfter?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  iconAfter,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button type={type} className={`${buttonStyles(variant, size)} ${className}`} {...rest}>
      {icon}
      {children}
      {iconAfter}
    </button>
  );
}
