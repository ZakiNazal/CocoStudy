import { useCallback, useEffect, useRef, useState } from 'react';
import { useGSAP } from '@gsap/react';
import { CalendarDays, Check, Keyboard, Layers, RotateCw, Shuffle, SlidersHorizontal } from 'lucide-react';
import { gsap, DUR, EASE, shouldAnimate } from '../../lib/motion';
import { gradePreview } from '../../lib/srs';
import { buildQueue, reschedules, type SessionMode } from '../../lib/review';
import { cardMastery } from '../../lib/mastery';
import MasteryBar from '../ui/MasteryBar';
import type { TickTone } from '../ui/TickStrip';
import type { Flashcard, Grade } from '../../types';

const GRADES: { grade: Grade; label: string; key: string; bg: string; fg: string; tone: TickTone }[] = [
  { grade: 1, label: 'Again', key: '1', bg: 'var(--pink-wash)', fg: 'var(--pink-ink)', tone: 'pink' },
  { grade: 2, label: 'Hard', key: '2', bg: 'var(--yellow-wash)', fg: 'var(--yellow-ink)', tone: 'yellow' },
  { grade: 3, label: 'Good', key: '3', bg: 'var(--accent-fill)', fg: '#ffffff', tone: 'green' },
  { grade: 4, label: 'Easy', key: '4', bg: 'var(--green-wash)', fg: 'var(--green-ink)', tone: 'cyan' },
];

const STATUS: Record<string, [string, string, string]> = {
  new: ['New', 'var(--paper-3)', 'var(--ink-2)'],
  learning: ['Learning', 'var(--pink-wash)', 'var(--pink-ink)'],
  lapsed: ['Learning', 'var(--pink-wash)', 'var(--pink-ink)'],
  review: ['Reviewing', 'var(--yellow-wash)', 'var(--yellow-ink)'],
};

const DAY = 86_400_000;

/** How many cards come back tomorrow, later this week, and after that. */
function comingUp(cards: Flashcard[], now: Date): [string, number][] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const day = (c: Flashcard) => Math.floor((new Date(c.srs.due).getTime() - start.getTime()) / DAY);
  const days = cards.map(day);
  return [
    ['Tomorrow', days.filter(d => d === 1).length],
    ['Later this week', days.filter(d => d >= 2 && d <= 7).length],
    ['After that', days.filter(d => d > 7).length],
  ];
}

/** The side panel: what is due, how the deck stands, and what comes back next. */
function Summary({
  cards,
  dueCount,
  onPractice,
  onCustomize,
  onBrowse,
}: {
  cards: Flashcard[];
  dueCount: number;
  onPractice?: () => void;
  onCustomize: () => void;
  onBrowse: () => void;
}) {
  const now = new Date();
  const counts = { pink: 0, yellow: 0, green: 0, none: 0 };
  for (const c of cards) counts[cardMastery(c.srs).ink] += 1;
  const minutes = Math.max(1, Math.round((dueCount * 45) / 60));

  return (
    <aside className="rounded-[20px] border border-[var(--rule)] bg-[var(--paper-2)] p-5 sm:p-6">
      <h2 className="display text-[1.5625rem] text-[var(--ink)]">Today’s review</h2>
      <p className="mt-1 text-sm text-[var(--ink-2)]">
        {dueCount > 0
          ? `${dueCount} ${dueCount === 1 ? 'card' : 'cards'} due · about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
          : 'Nothing due right now'}
      </p>

      <MasteryBar cards={cards} height={8} className="mt-5" />
      <ul className="mt-4 space-y-2.5">
        {(
          [
            ['Learning', counts.pink, 'var(--pink-ink)'],
            ['Reviewing', counts.yellow, 'var(--yellow-ink)'],
            ['Mastered', counts.green, 'var(--green-ink)'],
            ...(counts.none ? [['Not started', counts.none, 'var(--ink-3)'] as const] : []),
          ] as const
        ).map(([label, n, color]) => (
          <li key={label} className="flex items-center gap-2 text-sm text-[var(--ink)]">
            <span className="h-2 w-2 rounded-full" style={{ background: color }} />
            <span className="flex-1">{label}</span>
            <span className="text-[0.8125rem] text-[var(--ink-2)]">
              {n} {n === 1 ? 'card' : 'cards'}
            </span>
          </li>
        ))}
      </ul>

      <div className="my-5 border-t border-[var(--rule)]" />
      <p className="label">Coming up</p>
      <ul className="mt-3 space-y-3">
        {comingUp(cards, now).map(([when, n]) => (
          <li key={when} className="flex items-center gap-2.5 text-sm text-[var(--ink)]">
            <span className="flex h-[31px] w-[31px] items-center justify-center rounded-[9px] bg-[var(--accent-wash)] text-[var(--accent)]">
              <CalendarDays size={15} />
            </span>
            <span className="flex-1">{when}</span>
            <span className="text-[0.8125rem] text-[var(--ink-2)]">
              {n} {n === 1 ? 'card' : 'cards'}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-5 grid grid-cols-2 gap-2.5">
        {onPractice && (
          <button onClick={onPractice} className={sideButton}>
            <Shuffle size={15} className="text-[var(--ink-2)]" />
            Practice all
          </button>
        )}
        <button onClick={onBrowse} className={sideButton}>
          <Layers size={15} className="text-[var(--ink-2)]" />
          Browse
        </button>
        <button onClick={onCustomize} className={`${sideButton} ${onPractice ? 'col-span-2' : ''}`}>
          <SlidersHorizontal size={15} className="text-[var(--ink-2)]" />
          Rebuild deck
        </button>
      </div>
    </aside>
  );
}

const sideButton =
  'flex h-10 items-center justify-center gap-2 rounded-[10px] border border-[var(--rule)] bg-[var(--paper-2)] text-[0.8125rem] text-[var(--ink)] transition-colors hover:border-[var(--accent-line)] hover:text-[var(--accent)]';

/** The two-column frame every state of the cards view sits in. */
function Layout({ children, side }: { children: React.ReactNode; side: React.ReactNode }) {
  return (
    <div className="pb-safe [--pb-base:3rem] h-full overflow-y-auto px-4 pt-1 sm:px-8 md:px-11">
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_23.375rem]">
        {children}
        {side}
      </div>
    </div>
  );
}

interface ReviewSessionProps {
  cards: Flashcard[];
  onGrade: (cardId: string, grade: Grade) => void;
  onBrowse: () => void;
  /** Opens the deck-size dialog. */
  onCustomize: () => void;
}

function Done({
  heading,
  detail,
  onPractice,
  practiceLabel,
}: {
  heading: string;
  detail: string;
  onPractice?: () => void;
  practiceLabel?: string;
}) {
  return (
    <section className="flex min-h-[22rem] flex-col items-center justify-center rounded-[20px] border border-[var(--rule)] bg-[var(--paper-2)] px-6 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--green-wash)] text-[var(--green-ink)]">
        <Check size={22} strokeWidth={2.5} />
      </span>
      <p className="display mt-5 text-[1.625rem] text-[var(--ink)]">{heading}</p>
      <p className="mt-1.5 text-sm text-[var(--ink-2)]">{detail}</p>
      {onPractice && (
        <>
          <button
            onClick={onPractice}
            className="mt-6 inline-flex h-10 items-center gap-2 rounded-[10px] bg-[var(--accent-fill)] px-5 text-[0.8125rem] text-white transition-colors hover:bg-[var(--accent-fill-hover)]"
          >
            <RotateCw size={15} />
            {practiceLabel ?? 'Go again'}
          </button>
          <p className="mt-3 text-xs text-[var(--ink-3)]">
            Practice does not change when anything is next due.
          </p>
        </>
      )}
    </section>
  );
}

export default function ReviewSession({ cards, onGrade, onBrowse, onCustomize }: ReviewSessionProps) {
  const now = new Date();

  /**
   * The queue is captured once per session. Grading rewrites a card's due
   * date, so recomputing from props mid-session would drop cards out from
   * under the user as they answer them.
   */
  const [session, setSession] = useState<{ mode: SessionMode; queue: string[] }>(() => ({
    mode: 'review',
    queue: buildQueue(cards, 'review', now),
  }));
  const [position, setPosition] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [marks, setMarks] = useState<TickTone[]>([]);

  const { mode, queue } = session;

  /** Starts a fresh run. Practice takes the whole deck and changes nothing. */
  const start = useCallback(
    (next: SessionMode) => {
      setSession({ mode: next, queue: buildQueue(cards, next, new Date()) });
      setPosition(0);
      setRevealed(false);
      setMarks([]);
    },
    [cards],
  );

  const stage = useRef<HTMLDivElement>(null);
  const answer = useRef<HTMLDivElement>(null);

  const currentId = queue[position];
  const card = cards.find(c => c.id === currentId);
  const done = position >= queue.length;

  const grade = useCallback(
    (value: Grade) => {
      if (!card || !revealed) return;
      // Practice is deliberately read-only: the intervals are what the app is
      // for, and answering the same card five times in a minute would flatten
      // them.
      if (reschedules(mode)) onGrade(card.id, value);
      setMarks(m => [...m, GRADES.find(g => g.grade === value)!.tone]);
      setRevealed(false);
      setPosition(p => p + 1);
    },
    [card, revealed, onGrade, mode],
  );

  /*
   * Space reveals and 1–4 grade. Enter is deliberately not bound: it is the
   * key that activates whatever button has focus, and swallowing it here made
   * the rest of the page unusable from the keyboard.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === ' ') {
        e.preventDefault();
        setRevealed(true);
        return;
      }
      const match = GRADES.find(g => g.key === e.key);
      if (match) {
        e.preventDefault();
        grade(match.grade);
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [grade]);

  useGSAP(
    () => {
      if (!shouldAnimate()) return;
      gsap.from('[data-card]', { opacity: 0, y: 14, duration: DUR.base, ease: EASE.out });
    },
    { scope: stage, dependencies: [position] },
  );

  /*
   * The answer is struck onto the card with the marker ease — the app's own
   * highlighter gesture, used at the one moment recall actually happens. The
   * wipe is a mask that ends fully open, so if the tween is skipped the text
   * is simply there.
   */
  useGSAP(
    () => {
      if (!revealed || !shouldAnimate()) return;
      gsap.fromTo(
        answer.current,
        { clipPath: 'inset(0 100% 0 0)' },
        { clipPath: 'inset(0 0% 0 0)', duration: DUR.slow, ease: EASE.marker },
      );
    },
    { dependencies: [revealed, position] },
  );

  const dueNow = cards.filter(c => new Date(c.srs.due).getTime() <= now.getTime()).length;
  const practiseAll = cards.length > 0 ? () => start('practice') : undefined;
  const side = (
    <Summary
      cards={cards}
      dueCount={dueNow}
      onPractice={practiseAll}
      onCustomize={onCustomize}
      onBrowse={onBrowse}
    />
  );

  if (queue.length === 0) {
    return (
      <Layout side={side}>
        <Done
          heading="Nothing due right now."
          detail={
            cards.length > 0
              ? `Nothing is scheduled, but all ${cards.length} cards are here to practise.`
              : 'This set has no cards yet.'
          }
          onPractice={practiseAll}
          practiceLabel={`Practise all ${cards.length}`}
        />
      </Layout>
    );
  }

  if (done || !card) {
    return (
      <Layout side={side}>
        <Done
          heading={mode === 'practice' ? 'Practice done.' : 'Session done.'}
          detail={`${marks.length} ${marks.length === 1 ? 'card' : 'cards'} ${mode === 'practice' ? 'practised' : 'reviewed'
            }`}
          onPractice={practiseAll}
          practiceLabel={`Go through all ${cards.length} again`}
        />
      </Layout>
    );
  }

  const preview = gradePreview(card.srs, now);
  const [statusLabel, statusBg, statusFg] = STATUS[card.srs.state] ?? STATUS.new;
  const counter = `${String(position + 1).padStart(2, '0')} / ${String(queue.length).padStart(2, '0')}`;

  return (
    <Layout side={side}>
      <section
        ref={stage}
        className="rounded-[20px] border border-[var(--rule)] bg-[var(--paper-2)] p-5 sm:p-6"
      >
        <div className="flex items-center gap-3">
          <span className="shrink-0 text-[0.8125rem] text-[var(--ink)]">
            {mode === 'practice' ? 'Practice' : 'Card'} {position + 1} of {queue.length}
          </span>
          <div
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--paper-3)]"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={queue.length}
            aria-valuenow={position}
            aria-label={`Card ${position + 1} of ${queue.length} in this review.`}
          >
            <div
              className="h-full rounded-full bg-[var(--accent-fill)] transition-[width] duration-300"
              style={{ width: `${(position / queue.length) * 100}%` }}
            />
          </div>
          <span
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-2xs"
            style={{ background: statusBg, color: statusFg }}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: statusFg }} />
            {statusLabel}
          </span>
        </div>

        <div
          data-card
          // Anywhere on the card turns it over: the biggest target a thumb has.
          onClick={() => !revealed && setRevealed(true)}
          className="mt-5 flex min-h-[17rem] cursor-pointer flex-col rounded-[16px] sm:min-h-0 sm:cursor-auto border border-[var(--accent-line)] bg-[color-mix(in_srgb,var(--accent-wash)_45%,var(--paper-2))] px-5 py-6 sm:px-8 sm:py-7"
        >
          <div className="flex items-center justify-between">
            <span className="text-[0.625rem] uppercase tracking-[0.12em] text-[var(--accent)]">Question</span>
            <span className="flex items-center gap-2">
              <span className="read numeral text-[0.625rem] font-semibold text-[var(--ink-2)]">{counter}</span>
              {/* The one control that works whichever way round the card is. */}
              <button
                onClick={() => setRevealed(r => !r)}
                aria-label={revealed ? 'Turn the card back to the question' : 'Turn the card over'}
                title={revealed ? 'Turn back' : 'Turn over'}
                className="-my-2 -mr-2 flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--ink-3)] transition-colors duration-150 hover:bg-[var(--paper-2)] hover:text-[var(--ink)]"
              >
                <RotateCw
                  size={14}
                  className={`transition-transform duration-300 ${revealed ? 'rotate-180' : ''}`}
                />
              </button>
            </span>
          </div>

          <p className="display mt-3 text-[1.5rem] leading-[1.3] text-[var(--ink)] sm:text-[1.625rem]">
            {card.front}
          </p>

          {revealed ? (
            <div className="mt-5 border-t border-[color-mix(in_srgb,var(--accent-line)_60%,transparent)] pt-4">
              <span className="text-[0.625rem] uppercase tracking-[0.12em] text-[var(--accent)]">Answer</span>
              <div ref={answer}>
                <p className="read mt-2 text-[0.9375rem] leading-[1.7] text-[var(--ink-2)]">{card.back}</p>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setRevealed(true)}
              className="mt-auto flex h-12 w-full sm:mt-7 items-center justify-center gap-3 rounded-[12px] border border-[var(--rule)] bg-[var(--paper-2)] text-sm text-[var(--ink)] transition-colors duration-150 hover:border-[var(--accent-line)] hover:text-[var(--accent)]"
            >
              Show answer
              <kbd className="rounded-[6px] bg-[var(--paper-3)] px-1.5 py-0.5 text-2xs text-[var(--ink-2)] pointer-coarse:hidden">
                Space
              </kbd>
            </button>
          )}
        </div>

        {revealed && (
          <>
            <p className="mt-5 text-sm text-[var(--ink)]">How well did you remember it?</p>
            <div className="mt-3 grid grid-cols-4 gap-2 sm:gap-2.5">
              {GRADES.map(({ grade: value, label, key, bg, fg }) => (
                <button
                  key={value}
                  onClick={() => grade(value)}
                  className="flex min-h-[3.5rem] flex-col items-center justify-center gap-0.5 rounded-[11px] py-2.5 transition-[transform,filter] duration-150 hover:brightness-[0.97] active:scale-[0.97]"
                  style={{ background: bg, color: fg }}
                >
                  <span className="text-[0.9375rem]">{label}</span>
                  <span className="text-2xs opacity-80">
                    {preview[value]}
                    <span className="pointer-coarse:hidden"> · {key}</span>
                  </span>
                </button>
              ))}
            </div>
          </>
        )}

        <p className="mt-4 flex items-center gap-2 text-xs text-[var(--ink-2)] pointer-coarse:hidden">
          <Keyboard size={15} />
          Space to flip · 1–4 to rate
        </p>
      </section>
    </Layout>
  );
}
