import { Link } from 'react-router-dom';
import { useT } from '../i18n';

export function Wordmark({
  size = 'md',
  className = '',
  asLink = true,
}: {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  asLink?: boolean;
}) {
  const t = useT();
  const scale = size === 'sm' ? 'text-[1.35rem]' : size === 'lg' ? 'text-[2rem]' : 'text-[1.6rem]';

  const content = (
    <span className={`font-display leading-none tracking-[-0.02em] ${scale} ${className}`}>
      snapora<span className="wordmark-dot text-accent">.</span>
    </span>
  );

  if (!asLink) return content;

  return (
    <Link to="/" aria-label={t('nav.home')} className="inline-flex items-center rounded-xs">
      {content}
    </Link>
  );
}

/** Nhãn nhỏ phía trên tiêu đề — nhịp điệu biên tập, có một nét hồng phấn. */
export function Eyebrow({ children, className = '' }: { children: string; className?: string }) {
  return (
    <p className={`label text-ink-3 ${className}`}>
      <span className="mr-2.5 inline-block h-[3px] w-5 translate-y-[-2px] rounded-full bg-accent align-middle" />
      {children}
    </p>
  );
}
