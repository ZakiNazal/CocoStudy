import { useEffect, useRef, type ReactNode } from 'react';
import { useGSAP } from '@gsap/react';
import { X } from 'lucide-react';
import { gsap, DUR, EASE, shouldAnimate } from '../../lib/motion';

interface SheetProps {
  open: boolean;
  title: string;
  /** One quiet line under the title. */
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A panel that slides in from the right edge over a dimmed scrim, full height.
 * On a phone it rises from the bottom edge and takes the width.
 *
 * The panel's resting state is its finished state — open and in place — so a
 * skipped entrance (reduced motion, background tab) still renders correctly.
 */
export default function Sheet({ open, title, subtitle, onClose, children }: SheetProps) {
  const panel = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useGSAP(
    () => {
      if (!open || !shouldAnimate()) return;
      gsap.from(scrim.current, { opacity: 0, duration: DUR.quick });
      const phone = window.matchMedia('(max-width: 639px)').matches;
      gsap.from(panel.current, phone ? { yPercent: 100, duration: DUR.base, ease: EASE.out } : { xPercent: 100, duration: DUR.base, ease: EASE.out });
    },
    { dependencies: [open] },
  );

  // Move focus into the sheet so keyboard and screen-reader users land inside it.
  useEffect(() => {
    if (open) heading.current?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-stretch sm:justify-end">
      <div
        ref={scrim}
        onClick={onClose}
        aria-hidden="true"
        className="absolute inset-0 bg-[#0d1530]/45"
      />

      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[20px] border border-[var(--rule)] bg-[var(--paper-2)] shadow-[-24px_0_60px_rgba(13,21,51,0.18)] sm:h-full sm:max-h-none sm:max-w-[35rem] sm:rounded-none sm:rounded-l-[22px] sm:border-y-0 sm:border-r-0"
      >
        {/* The grab handle a bottom sheet wears on a phone. */}
        <span aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-[var(--rule)] sm:hidden" />
        <header className="flex items-center justify-between gap-4 border-b border-[var(--rule)] px-6 py-5 sm:px-7">
          <div className="min-w-0">
            <h2 ref={heading} tabIndex={-1} className="display text-[1.5625rem] text-[var(--ink)]">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-[0.8125rem] text-[var(--ink-2)]">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label={`Close ${title.toLowerCase()}`}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[var(--paper-3)] text-[var(--ink-2)] transition-colors hover:text-[var(--ink)]"
          >
            <X size={16} />
          </button>
        </header>

        <div className="pb-safe [--pb-base:1.5rem] min-h-0 flex-1 overflow-y-auto px-6 pt-6 sm:px-7">{children}</div>
      </div>
    </div>
  );
}
