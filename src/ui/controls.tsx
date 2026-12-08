import { useId } from 'react';
import type { ReactNode } from 'react';

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
  disabled?: boolean;
  /** Nhãn phụ bên phải, ví dụ giá trị mặc định. */
  hint?: string;
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  onChange,
  format,
  disabled,
  hint,
}: SliderProps) {
  const id = useId();
  const display = format ? format(value) : value.toFixed(2);

  return (
    <div className="w-full">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="label-sm text-current opacity-65">
          {label}
        </label>
        <span className="tabular font-mono text-label text-current opacity-80">{display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-valuetext={display}
        aria-describedby={hint ? `${id}-hint` : undefined}
      />
      {hint ? (
        <p
          id={`${id}-hint`}
          className="mt-1 text-label leading-relaxed text-current opacity-50"
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

interface SegmentedProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  size?: 'sm' | 'md';
  /** Bề mặt chứa control: nền tối hay nền sáng. */
  tone?: 'dark' | 'light';
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  size = 'md',
  tone = 'dark',
}: SegmentedProps<T>) {
  const container = tone === 'dark' ? 'bg-night-ink/10' : 'bg-sand';
  const activeClass =
    tone === 'dark'
      ? 'bg-night-ink text-night shadow-control-dark'
      : 'bg-card text-ink shadow-hairline';
  const idleClass =
    tone === 'dark'
      ? 'text-night-ink/70 hover:text-night-ink'
      : 'text-ink-2 hover:text-ink';

  return (
    <div
      role="group"
      aria-label={label}
      className={`flex w-full rounded-full p-1 ${container}`}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={[
              'flex flex-1 items-center justify-center gap-1.5 rounded-full font-sans font-medium tracking-[0.01em] transition-all duration-200',
              size === 'sm' ? 'h-7 px-2 text-micro' : 'h-8 px-3 text-caption',
              active ? activeClass : idleClass,
            ].join(' ')}
          >
            {option.icon}
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
