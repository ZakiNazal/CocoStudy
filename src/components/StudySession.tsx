import { useEffect, useRef, useState } from 'react';
import { useGSAP } from '@gsap/react';
import { ChevronRight, FileText, HelpCircle, Layers, MessageCircle, type LucideIcon } from 'lucide-react';
import { gsap, DUR, EASE, shouldAnimate } from '../lib/motion';
import { setMastery } from '../lib/mastery';
import { isDue } from '../lib/srs';
import NotesView from './notes/NotesView';
import ReviewSession from './cards/ReviewSession';
import CardBrowser from './cards/CardBrowser';
import CardCustomizeModal from './cards/CardCustomizeModal';
import { clampCardCount } from '../lib/review';
import { generateFlashcards } from '../services/ai';
import QuizView, { emptyRun, type QuizRun } from './quiz/QuizView';
import TutorView from './tutor/TutorView';
import MasteryBar from './ui/MasteryBar';
import CocoHelper from './coco/CocoHelper';
import type { StudyTab as Tab } from '../lib/coco';
import type { Grade, StudySet } from '../types';

/** Remembered across sets, the way the quiz remembers its own options. */
const DECK_SIZE_KEY = 'cocostudy_deck_size';

interface StudySessionProps {
  set: StudySet;
  onBack: () => void;
  onUpdateSet: (set: StudySet) => void;
  onGradeCard: (setId: string, cardId: string, grade: Grade) => void;
  /** Whether Coco, the helper, is shown. */
  coco: boolean;
  onHideCoco: () => void;
}

export default function StudySession({
  set,
  onBack,
  onUpdateSet,
  onGradeCard,
  coco,
  onHideCoco,
}: StudySessionProps) {
  const [tab, setTab] = useState<Tab>('notes');
  const [browsing, setBrowsing] = useState(false);
  const [quizRun, setQuizRun] = useState<QuizRun>(() => emptyRun(set.quiz));
  const [deckOpen, setDeckOpen] = useState(false);
  const [deckBusy, setDeckBusy] = useState(false);
  const [deckError, setDeckError] = useState<string | null>(null);
  const [deckCount, setDeckCount] = useState(() => {
    const saved = Number(localStorage.getItem(DECK_SIZE_KEY));
    return clampCardCount(saved || set.flashcards.length || 10);
  });

  /**
   * Writes a new deck from the guide. The old cards go with their schedules,
   * which the dialog says plainly before this can be reached.
   */
  const rebuildDeck = async (count: number) => {
    setDeckBusy(true);
    setDeckError(null);
    try {
      const flashcards = await generateFlashcards(set.summary, count);
      if (flashcards.length === 0) {
        setDeckError('No cards came back. Try again.');
        return;
      }
      onUpdateSet({ ...set, flashcards });
      setDeckOpen(false);
    } catch (e) {
      setDeckError(e instanceof Error ? e.message : 'Could not write new cards.');
    } finally {
      setDeckBusy(false);
    }
  };
  const body = useRef<HTMLDivElement>(null);

  const mastery = Math.round(setMastery(set.flashcards) * 100);
  const due = set.flashcards.filter(c => isDue(c.srs, new Date())).length;

  /*
   * Only a change of set resets the shell. This used to also key on the
   * summary and the chat history, which meant sending one tutor message or
   * saving a note threw away an in-progress quiz and the review position.
   */
  useEffect(() => {
    setTab('notes');
    setBrowsing(false);
    setQuizRun(emptyRun(set.quiz));
    // Keyed on the set, not on the quiz array: a write to the set hands us a
    // new array every time and would otherwise wipe a part-finished quiz.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set.id]);

  useGSAP(
    () => {
      if (!shouldAnimate()) return;
      gsap.from('[data-panel]', { opacity: 0, y: 8, duration: DUR.base, ease: EASE.out });
    },
    { scope: body, dependencies: [tab, browsing] },
  );

  const tabs: { id: Tab; label: string; icon: LucideIcon; badge?: number }[] = [
    { id: 'notes', label: 'Notes', icon: FileText },
    { id: 'cards', label: 'Cards', icon: Layers, badge: due },
    { id: 'quiz', label: 'Quiz', icon: HelpCircle },
    { id: 'tutor', label: 'CocoTutor', icon: MessageCircle },
  ];
  const current = tabs.find(t => t.id === tab)!;
  const kind = { TEXT: 'Text', AUDIO: 'Recording', DOCUMENT: 'Document' }[set.contentType] ?? 'Study';

  return (
    <div className="flex h-full flex-col">
      {/* The workspace bar: where you are, and how far along the set is. */}
      <header className="shrink-0 border-b border-[var(--rule)] bg-[var(--paper-2)]">
        <div
          className={`flex h-[68px] items-center gap-3 pl-16 pr-4 sm:pr-6 md:px-11 ${coco ? 'pr-16 sm:pr-6' : ''
            }`}
        >
          <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-2.5 text-[0.8125rem]">
            <button
              onClick={onBack}
              aria-label="Back to library"
              className="shrink-0 text-[var(--ink-2)] transition-colors hover:text-[var(--accent)]"
            >
              Workspace
            </button>
            <ChevronRight size={13} className="shrink-0 text-[var(--ink-3)]" />
            <span className="truncate text-[var(--ink)]">{set.title}</span>
          </nav>

          <div className="flex shrink-0 items-center gap-2.5" title={`${mastery}% of cards mastered`}>
            <MasteryBar cards={set.flashcards} height={5} className="hidden w-28 sm:flex" />
            <span className="numeral hidden whitespace-nowrap rounded-full bg-[var(--accent-wash)] px-2.5 py-1 text-xs text-[var(--accent)] min-[420px]:inline">
              {mastery}% mastered
            </span>
          </div>
        </div>
      </header>

      {/* The set's heading and the four ways into it. */}
      <div className="shrink-0 px-4 pb-4 pt-5 sm:px-8 md:px-11 md:pt-8">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            <p className="label text-[var(--accent)]">
              {current.label} · {kind} set
            </p>
            <h1 className="display mt-1.5 line-clamp-2 text-[1.375rem] leading-[1.18] text-[var(--ink)] sm:text-[2.125rem]">
              {set.title}
            </h1>
          </div>

          {/*
           * On a phone the four views divide the full width; from sm up they
           * sit beside the title as a segmented control.
           */}
          <nav
            className="flex w-full gap-1 rounded-[11px] bg-[var(--paper-3)] p-1 sm:w-auto"
            aria-label="Study views"
          >
            {tabs.map(({ id, label, icon: Icon, badge }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                aria-current={tab === id ? 'page' : undefined}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-[8px] border px-2 py-2 text-[0.8125rem] transition-colors duration-150 sm:flex-none sm:px-3 ${tab === id
                    ? 'border-[var(--rule)] bg-[var(--paper-2)] text-[var(--accent)]'
                    : 'border-transparent text-[var(--ink-2)] hover:text-[var(--ink)]'
                  }`}
              >
                <Icon size={15} className="hidden shrink-0 min-[380px]:block" />
                {label}
                {badge ? (
                  <span className="numeral rounded-full bg-[var(--due-wash)] px-1.5 text-2xs leading-[1.4] text-[var(--due-ink)]">
                    {badge}
                  </span>
                ) : null}
              </button>
            ))}
          </nav>
        </div>
      </div>

      {/*
       * The shell does not scroll. Each panel owns its own scrolling, which is
       * what lets the tutor pin its composer and the quiz pin its footer
       * instead of having them pushed off the bottom of a shared scroller.
       */}
      <div ref={body} className="min-h-0 flex-1 overflow-hidden">
        {tab === 'notes' && (
          <div data-panel className="h-full">
            <NotesView
              set={set}
              onUpdateSet={onUpdateSet}
              onOpenTab={next => {
                setTab(next);
                setBrowsing(false);
              }}
            />
          </div>
        )}

        {tab === 'cards' && (
          <div data-panel className="h-full">
            {browsing ? (
              <CardBrowser cards={set.flashcards} onExit={() => setBrowsing(false)} />
            ) : (
              <ReviewSession
                // A rebuilt deck is a different deck, so the run starts over
                // rather than continuing against cards that no longer exist.
                key={`${set.id}:${set.flashcards.length}`}
                cards={set.flashcards}
                onGrade={(cardId, grade) => onGradeCard(set.id, cardId, grade)}
                onBrowse={() => setBrowsing(true)}
                onCustomize={() => setDeckOpen(true)}
              />
            )}
          </div>
        )}

        {tab === 'quiz' && (
          <div data-panel className="h-full">
            <QuizView
              quiz={set.quiz}
              attempts={set.quizAttempts}
              summary={set.summary}
              run={quizRun}
              onRunChange={setQuizRun}
              onUpdateQuiz={newQuiz =>
                onUpdateSet({ ...set, quiz: newQuiz, quizAttempts: [] })
              }
              onSubmit={attempt =>
                onUpdateSet({ ...set, quizAttempts: [...set.quizAttempts, attempt] })
              }
            />
          </div>
        )}

        {tab === 'tutor' && (
          <div data-panel className="h-full">
            <TutorView
              key={set.id}
              title={set.title}
              summary={set.summary}
              history={set.chatHistory}
              onHistoryChange={chatHistory => onUpdateSet({ ...set, chatHistory })}
              coco={coco}
              sources={{
                sections: (set.summary.match(/^##[ \t]/gm) ?? []).length,
                cards: set.flashcards.length,
                questions: set.quiz.length,
              }}
            />
          </div>
        )}
      </div>

      {/*
       * In the tutor, Coco is the one answering, so from sm up — where the
       * helper would sit on the send button — it steps out of the corner and
       * into the conversation. On a phone it lives up in the header instead
       * and stays put.
       */}
      {coco && (
        <div className={tab === 'tutor' ? 'sm:hidden' : undefined}>
          <CocoHelper
            scene={{ kind: 'study', tab, due, mastery, cards: set.flashcards.length }}
            onHide={onHideCoco}
            onAction={id => {
              if (id.startsWith('tab:')) {
                setTab(id.slice(4) as Tab);
                setBrowsing(false);
              }
            }}
          />
        </div>
      )}

      <CardCustomizeModal
        isOpen={deckOpen}
        onClose={() => {
          setDeckOpen(false);
          setDeckError(null);
        }}
        cards={set.flashcards}
        count={deckCount}
        onCountChange={next => {
          setDeckCount(next);
          try {
            localStorage.setItem(DECK_SIZE_KEY, String(next));
          } catch {
            // Private mode: the choice just does not outlive the session.
          }
        }}
        onGenerate={rebuildDeck}
        isGenerating={deckBusy}
        error={deckError}
      />
    </div>
  );
}
