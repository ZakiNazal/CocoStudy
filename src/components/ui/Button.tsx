import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'ghost' | 'quiet' | 'danger';
type Size = 'sm' | 'md';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  children: ReactNode;
}

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-[var(--accent-fill)] text-white hover:bg-[var(--accent-fill-hover)]',
  ghost:
    'border border-[var(--rule)] bg-[var(--paper-2)] text-[var(--ink)] hover:border-[var(--accent-line)] hover:text-[var(--accent)]',
  quiet: 'text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--paper-3)]',
  danger: 'bg-[var(--pink-ink)] text-white hover:brightness-110',
};

const SIZES: Record<Size, string> = {
  sm: 'h-9 px-3.5 text-[0.8125rem] gap-2',
  md: 'h-11 px-5 text-sm gap-2',
};

export default function Button({
  variant = 'ghost',
  size = 'md',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      className={[
        'inline-flex items-center justify-center rounded-[10px] font-mono',
        // Press feedback: scale 0.97, instant. No JS needed.
        'transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.4,0,0.2,1)]',
        'active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100',
        VARIANTS[variant],
        SIZES[size],
        className,
      ].join(' ')}
    >
      {children}
    </button>
  );
}
