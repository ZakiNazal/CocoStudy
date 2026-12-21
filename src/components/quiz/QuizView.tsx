import { useEffect, useMemo, useRef, useState } from 'react';
import { useGSAP } from '@gsap/react';
import { ArrowRight, Check, Edit3, HelpCircle, ListChecks, RotateCcw, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { gsap, DUR, EASE, STAGGER, shouldAnimate } from '../../lib/motion';
import {
  UNANSWERED,
  isAnswered,
  isCorrect,
  scoreVerdict,
  unansweredCount,
} from '../../lib/quiz';
import { createQuiz } from '../../lib/quizGenerator';
import type { TickTone } from '../ui/TickStrip';
import Banner from '../ui/Banner';
import QuizCustomizeModal from './QuizCustomizeModal';
import type { QuizAttempt, QuizOptions, QuizQuestion } from '../../types';

export interface QuizRun {
  answers: (number | string)[];
  graded: boolean;
  essayGrades?: Record<number, boolean>;
}

export function emptyRun(quiz: QuizQuestion[]): QuizRun {
  return {
    answers: quiz.map(q => (q.type === 'essay' ? '' : UNANSWERED)),
    graded: false,
    essayGrades: {},
  };
}

interface QuizViewProps {
  quiz: QuizQuestion[];
  attempts: QuizAttempt[];
  summary?: string;
  run: QuizRun;
  onRunChange: (run: QuizRun) => void;
  onSubmit: (attempt: QuizAttempt) => void;
  onUpdateQuiz?: (newQuiz: QuizQuestion[]) => void;
}

const LETTERS = 'ABCDEFGH';
const STORAGE_KEY = 'cocostudy_last_quiz_options';

export default function QuizView({
  quiz,
  attempts,
  summary = '',
  run,
  onRunChange,
  onSubmit,
  onUpdateQuiz,
}: QuizViewProps) {
  const { answers, graded, essayGrades = {} } = run;
  const scroller = useRef<HTMLDivElement>(null);
  const result = useRef<HTMLDivElement>(null);

  // Load last selected options from localStorage or defaults
  const [options, setOptions] = useState<QuizOptions>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as QuizOptions;
        if (parsed.types && parsed.types.length > 0 && parsed.count) {
          return parsed;
        }
      }
    } catch {
      // ignore JSON error
    }
    return { types: ['mcq', 'true_false', 'essay'], count: 5 };
  });

  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);

  // Check if opened for the first time
  useEffect(() => {
    if (quiz.length === 0) {
      setIsCustomizeOpen(true);
    }
  }, [quiz.length]);

  const quizKey = quiz.map(q => q.id).join('|');

  const setAnswers = (next: (number | string)[]) =>
    onRunChange({ answers: next, graded, essayGrades });

  const setEssayGrade = (qIndex: number, pass: boolean) => {
    const nextGrades = { ...essayGrades, [qIndex]: pass };
    onRunChange({ answers, graded, essayGrades: nextGrades });
  };

  // Compute final effective score including essay self-grades
  const score = useMemo(() => {
    return quiz.reduce((total, q, i) => {
      if (q.type === 'essay') {
        // If graded and user marked pass/fail
        if (essayGrades[i] !== undefined) {
          return total + (essayGrades[i] ? 1 : 0);
        }
        return total + (isCorrect(q, answers[i] ?? '') ? 1 : 0);
      }
      return total + (isCorrect(q, answers[i] ?? UNANSWERED) ? 1 : 0);
    }, 0);
  }, [quiz, answers, essayGrades]);

  const left = unansweredCount(answers, quiz);

  const ticks: TickTone[] = quiz.map((question, i) => {
    const ans = answers[i] ?? (question.type === 'essay' ? '' : UNANSWERED);
    const answered = isAnswered(question, ans);

    if (!answered) return 'empty';
    if (!graded) return 'ink';

    if (question.type === 'essay') {
      if (essayGrades[i] !== undefined) {
        return essayGrades[i] ? 'green' : 'pink';
      }
      return ans ? 'green' : 'pink';
    }

    return isCorrect(question, ans) ? 'green' : 'pink';
  });

  useGSAP(
    () => {
      if (!graded || !shouldAnimate()) return;
      gsap.from(result.current, { opacity: 0, y: -8, duration: DUR.base, ease: EASE.out });
    },
    { dependencies: [graded] },
  );

  useGSAP(
    () => {
      if (!shouldAnimate()) return;
      gsap.from('[data-question]', {
        opacity: 0,
        y: 12,
        duration: DUR.base,
        ease: EASE.out,
        stagger: STAGGER.micro,
      });
    },
    { scope: scroller, dependencies: [quizKey] },
  );

  const handleOptionsChange = (newOpts: QuizOptions) => {
    setOptions(newOpts);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newOpts));
    } catch {
      // ignore
    }
  };

  const handleGenerate = async (opts: QuizOptions) => {
    setIsGenerating(true);
    setGenerationError(null);
    try {
      const generated = await createQuiz(summary, opts);
      if (generated && generated.length > 0) {
        if (onUpdateQuiz) {
          onUpdateQuiz(generated);
        }
        onRunChange(emptyRun(generated));
        setIsCustomizeOpen(false);
        scroller.current?.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        setGenerationError('Unable to generate quiz. Please try again.');
      }
    } catch (e) {
      setGenerationError(e instanceof Error ? e.message : 'Quiz generation failed.');
    } finally {
      setIsGenerating(false);
    }
  };

  const submit = () => {
    onRunChange({ answers, graded: true, essayGrades });
    onSubmit({
      id: `attempt-${Date.now()}`,
      takenAt: new Date().toISOString(),
      answers,
      score,
    });
    scroller.current?.scrollTo({ top: 0, behavior: shouldAnimate() ? 'smooth' : 'auto' });
  };

  const retakeSame = () => {
    onRunChange(emptyRun(quiz));
    scroller.current?.scrollTo({ top: 0, behavior: shouldAnimate() ? 'smooth' : 'auto' });
  };

  const handleTryAgainWithModal = () => {
    // Opens the customization popup with the exact options they picked the first time!
    setIsCustomizeOpen(true);
  };

  const best = attempts.reduce((max, a) => Math.max(max, a.score), 0);

  if (quiz.length === 0) {
    return (
      <div className="flex h-full items-center justify-center px-6">
        <div className="max-w-md rounded-[20px] border border-[var(--rule)] bg-[var(--paper-2)] px-8 py-10 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-[12px] bg-[var(--yellow-wash)] text-[var(--yellow-ink)]">
            <Sparkles size={22} />
          </span>
          <p className="display mt-4 text-[1.5625rem] text-[var(--ink)]">No quiz yet</p>
          <p className="mt-2 text-sm text-[var(--ink-2)]">
            Configure your question types and length to generate a personalized study quiz.
          </p>
          <button
            onClick={() => setIsCustomizeOpen(true)}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-[10px] bg-[var(--accent-fill)] px-5 text-[0.8125rem] text-white hover:bg-[var(--accent-fill-hover)]"
          >
            <Sparkles size={14} />
            Choose questions and generate
          </button>
        </div>

        <QuizCustomizeModal
          isOpen={isCustomizeOpen}
          onClose={() => setIsCustomizeOpen(false)}
          options={options}
          onOptionsChange={handleOptionsChange}
          onGenerate={handleGenerate}
          isGenerating={isGenerating}
          hasExistingQuiz={quiz.length > 0}
        />
      </div>
    );
  }

  const answeredCount = quiz.length - left;
  const percent = Math.round((score / quiz.length) * 100);
  const missed = graded ? quiz.map((q, i) => [q, i] as const).filter(([, i]) => ticks[i] === 'pink') : [];

  const jumpTo = (i: number) => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-question="${i}"]`);
    const pane = scroller.current;
    if (!el || !pane) return;
    pane.scrollTo({
      top: pane.scrollTop + el.getBoundingClientRect().top - pane.getBoundingClientRect().top - 16,
      behavior: shouldAnimate() ? 'smooth' : 'auto',
    });
  };

  const tile: Record<TickTone, [string, string]> = {
    empty: ['var(--paper-3)', 'var(--ink-2)'],
    current: ['var(--paper-2)', 'var(--accent)'],
    ink: ['var(--accent-wash)', 'var(--accent)'],
    green: ['var(--green-wash)', 'var(--green-ink)'],
    pink: ['var(--pink-wash)', 'var(--pink-ink)'],
    yellow: ['var(--yellow-wash)', 'var(--yellow-ink)'],
    cyan: ['var(--accent-wash)', 'var(--accent)'],
  };

  return (
    <div ref={scroller} className="pb-safe [--pb-base:0px] sm:[--pb-base:3rem] h-full overflow-y-auto px-4 pt-1 sm:px-8 md:px-11">
      <QuizCustomizeModal
        isOpen={isCustomizeOpen}
        onClose={() => setIsCustomizeOpen(false)}
        options={options}
        onOptionsChange={handleOptionsChange}
        onGenerate={handleGenerate}
        isGenerating={isGenerating}
        hasExistingQuiz={quiz.length > 0}
      />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_23.375rem]">
        <div className="min-w-0 space-y-5">
          {generationError && (
            <Banner tone="error" onDismiss={() => setGenerationError(null)}>
              {generationError}
            </Banner>
          )}

          <ol className="space-y-5">
            {quiz.map((question, qi) => {
              const currentAnswer = answers[qi] ?? (question.type === 'essay' ? '' : UNANSWERED);
              const qType = question.type || 'mcq';
              const TypeIcon = qType === 'essay' ? Edit3 : qType === 'true_false' ? HelpCircle : ListChecks;
              const typeLabel =
                qType === 'essay' ? 'Short answer' : qType === 'true_false' ? 'True or false' : 'Multiple choice';
              const choices = qType === 'true_false' ? ['True', 'False'] : question.options;

              return (
                <li
                  key={question.id}
                  data-question={qi}
                  className="rounded-[20px] border border-[var(--rule)] bg-[var(--paper-2)] p-5 sm:p-6"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-[0.625rem] uppercase tracking-[0.12em] text-[var(--accent)]">
                      <TypeIcon size={12} />
                      {typeLabel}
                    </span>
                    <span className="text-xs text-[var(--ink-2)]">
                      Question {qi + 1} of {quiz.length}
                    </span>
                  </div>

                  <fieldset className="mt-2">
                    <legend className="display text-[1.375rem] leading-[1.32] text-[var(--ink)] sm:text-[1.5rem]">
                      {question.question}
                    </legend>

                    {qType !== 'essay' && (
                      <div className={`mt-4 ${qType === 'true_false' ? 'grid grid-cols-2 gap-2.5' : 'space-y-2.5'}`}>
                        {choices.map((option, oi) => {
                          const picked = currentAnswer === oi;
                          const correct = oi === question.correctAnswerIndex;
                          const state = graded
                            ? correct
                              ? 'right'
                              : picked
                                ? 'wrong'
                                : 'rest'
                            : picked
                              ? 'picked'
                              : 'idle';
                          const look = {
                            idle: ['var(--paper-2)', 'var(--rule)', 'var(--ink)', 'var(--paper-3)', 'var(--ink-2)'],
                            picked: ['var(--accent-wash)', 'var(--accent)', 'var(--ink)', 'var(--accent-fill)', '#ffffff'],
                            right: ['var(--green-wash)', 'var(--green)', 'var(--green-ink)', 'var(--green-ink)', '#ffffff'],
                            wrong: ['var(--pink-wash)', 'var(--pink)', 'var(--pink-ink)', 'var(--pink-ink)', '#ffffff'],
                            rest: ['var(--paper-2)', 'var(--rule)', 'var(--ink-2)', 'var(--paper-3)', 'var(--ink-3)'],
                          }[state];

                          return (
                            <button
                              key={oi}
                              type="button"
                              role="radio"
                              aria-checked={picked}
                              disabled={graded}
                              onClick={() => {
                                const next = [...answers];
                                next[qi] = oi;
                                setAnswers(next);
                              }}
                              className={`flex w-full items-center gap-3 rounded-[12px] border px-3.5 py-3 text-left transition-[border-color,background-color] duration-150 ${
                                graded ? 'cursor-default' : 'hover:border-[var(--accent-line)]'
                              }`}
                              style={{ background: look[0], borderColor: look[1], color: look[2], borderWidth: state === 'right' || state === 'wrong' || state === 'picked' ? 1.5 : 1 }}
                            >
                              <span
                                aria-hidden="true"
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[0.8125rem]"
                                style={{ background: look[3], color: look[4] }}
                              >
                                {state === 'right' ? (
                                  <Check size={15} strokeWidth={2.5} />
                                ) : state === 'wrong' ? (
                                  <X size={15} strokeWidth={2.5} />
                                ) : qType === 'true_false' ? (
                                  option[0]
                                ) : (
                                  (LETTERS[oi] ?? String(oi + 1))
                                )}
                              </span>
                              <span className="flex-1 text-[0.9375rem] leading-snug">{option}</span>
                              {graded && picked && (
                                <span className="shrink-0 text-2xs">Your answer</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {qType === 'essay' && (
                      <div className="mt-4 space-y-3">
                        <textarea
                          rows={3}
                          disabled={graded}
                          value={typeof currentAnswer === 'string' ? currentAnswer : ''}
                          onChange={e => {
                            const next = [...answers];
                            next[qi] = e.target.value;
                            setAnswers(next);
                          }}
                          placeholder="Answer in your own words…"
                          className="read w-full rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3.5 text-sm leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-80"
                        />

                        {graded && (
                          <div className="space-y-3 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-4">
                            {question.sampleAnswer && (
                              <div>
                                <span className="label text-[var(--accent)]">Model answer</span>
                                <p className="read mt-1 text-sm leading-relaxed text-[var(--ink)]">
                                  {question.sampleAnswer}
                                </p>
                              </div>
                            )}

                            {question.keyPoints && question.keyPoints.length > 0 && (
                              <div>
                                <span className="label">Key points to check</span>
                                <ul className="read mt-1 list-disc space-y-1 pl-4 text-[0.8125rem] text-[var(--ink-2)]">
                                  {question.keyPoints.map((kp, kpi) => (
                                    <li key={kpi}>{kp}</li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            <div className="flex items-center justify-between border-t border-[var(--rule)] pt-3">
                              <span className="text-xs text-[var(--ink-2)]">How did you do?</span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEssayGrade(qi, true)}
                                  className={`inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1 text-xs transition-colors ${
                                    essayGrades[qi] === true
                                      ? 'bg-[var(--green-ink)] text-white'
                                      : 'bg-[var(--green-wash)] text-[var(--green-ink)]'
                                  }`}
                                >
                                  <Check size={12} /> Got it
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEssayGrade(qi, false)}
                                  className={`inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1 text-xs transition-colors ${
                                    essayGrades[qi] === false
                                      ? 'bg-[var(--pink-ink)] text-white'
                                      : 'bg-[var(--pink-wash)] text-[var(--pink-ink)]'
                                  }`}
                                >
                                  <X size={12} /> Review
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </fieldset>

                  {graded && question.explanation && (
                    <div className="mt-4 flex gap-3 rounded-[12px] bg-[var(--accent-wash)] px-4 py-3.5">
                      <Sparkles size={18} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                      <div>
                        <p className="text-sm text-[var(--ink)]">
                          {ticks[qi] === 'green' ? 'Why this is right' : 'Why'}
                        </p>
                        <p className="read mt-0.5 text-[0.8125rem] leading-[1.6] text-[var(--ink-2)]">
                          {question.explanation}
                        </p>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>

          {/* Submit when not yet marked. Stacked on a phone: the count reads
              above the button rather than squeezing it to half a thumb. */}
          {!graded && (
            <div className="sticky -bottom-px z-10 -mx-4 flex items-center justify-between gap-3 rounded-t-[16px] border-b-0 sm:mx-0 sm:border-b sm:rounded-[16px] border border-[var(--rule)] bg-[var(--paper-2)] py-2.5 pl-4 pr-2.5 shadow-[0_10px_30px_rgba(13,21,51,0.12)] sm:static sm:rounded-[20px] sm:px-5 sm:py-4 sm:shadow-none">
              <span className="text-[0.8125rem] text-[var(--ink-2)]">
                {left > 0 ? `${left} unanswered` : 'All questions answered'}
              </span>
              <button
                onClick={submit}
                disabled={left === quiz.length}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-[10px] bg-[var(--accent-fill)] px-5 text-[0.8125rem] text-white transition-colors hover:bg-[var(--accent-fill-hover)] active:scale-[0.98] disabled:opacity-50 sm:h-10"
              >
                Submit quiz
                <ArrowRight size={15} />
              </button>
            </div>
          )}
        </div>

        {/* Score panel */}
        <aside ref={result} className="space-y-5 xl:sticky xl:top-0">
          <div className="rounded-[20px] border border-[var(--rule)] bg-[var(--paper-2)] p-5 sm:p-6">
            <h2 className="display text-[1.5625rem] text-[var(--ink)]">{graded ? 'Your score' : 'Your quiz'}</h2>
            <p className="mt-1 text-sm text-[var(--ink-2)]">
              {quiz.length} {quiz.length === 1 ? 'question' : 'questions'}
            </p>

            <p className="mt-4 flex items-baseline gap-2.5">
              <span className="display numeral whitespace-nowrap text-[2.75rem] leading-none text-[var(--accent)]">
                {graded ? score : answeredCount} / {quiz.length}
              </span>
              <span className="whitespace-nowrap text-sm text-[var(--ink-2)]">
                {graded ? `${percent}% correct` : 'answered'}
              </span>
            </p>
            {graded && (
              <p className="mt-2 text-[0.8125rem] leading-snug text-[var(--ink-2)]">
                {scoreVerdict(score, quiz.length)}
              </p>
            )}

            <div className="mt-5 flex flex-wrap gap-1.5" aria-label="Questions">
              {ticks.map((tone, i) => {
                const [bg, fg] = tile[tone];
                return (
                  <button
                    key={i}
                    onClick={() => jumpTo(i)}
                    aria-label={`Go to question ${i + 1}`}
                    className="flex h-[34px] w-[34px] items-center justify-center rounded-[9px] text-[0.8125rem] transition-transform hover:-translate-y-px"
                    style={{ background: bg, color: fg }}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-2xs text-[var(--ink-2)]">
              {(graded
                ? [
                    ['Correct', 'var(--green-ink)'],
                    ['Missed', 'var(--pink-ink)'],
                  ]
                : [
                    ['Answered', 'var(--accent)'],
                    ['Not yet', 'var(--ink-3)'],
                  ]
              ).map(([label, color]) => (
                <span key={label} className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
                  {label}
                </span>
              ))}
            </div>

            {attempts.length > 1 && (
              <p className="mt-3 text-xs text-[var(--ink-2)]">
                Best of {attempts.length} attempts: {best}/{quiz.length}
              </p>
            )}

            {missed.length > 0 && (
              <>
                <div className="my-5 border-t border-[var(--rule)]" />
                <p className="label">To revisit</p>
                <ul className="mt-3 space-y-2">
                  {missed.map(([q, i]) => (
                    <li key={q.id}>
                      <button
                        onClick={() => jumpTo(i)}
                        className="flex w-full items-center gap-2.5 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] px-3 py-2.5 text-left transition-colors hover:border-[var(--accent-line)]"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-[0.8125rem] text-[var(--ink)]">{q.question}</span>
                          <span className="text-xs text-[var(--ink-2)]">Question {i + 1}</span>
                        </span>
                        <span className="shrink-0 rounded-full bg-[var(--pink-wash)] px-2 py-0.5 text-2xs text-[var(--pink-ink)]">
                          Missed
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <div className="mt-5 space-y-2.5">
              {graded && (
                <>
                  <button
                    onClick={handleTryAgainWithModal}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[var(--accent-fill)] text-[0.8125rem] text-white transition-colors hover:bg-[var(--accent-fill-hover)]"
                  >
                    <Sparkles size={15} />
                    New questions
                  </button>
                  <button onClick={retakeSame} className={quizSideButton}>
                    <RotateCcw size={15} className="text-[var(--ink-2)]" />
                    Retake these
                  </button>
                </>
              )}
              <button onClick={() => setIsCustomizeOpen(true)} className={quizSideButton}>
                <SlidersHorizontal size={15} className="text-[var(--ink-2)]" />
                Customize quiz
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

const quizSideButton =
  'flex h-10 w-full items-center justify-center gap-2 rounded-[10px] border border-[var(--rule)] bg-[var(--paper-2)] text-[0.8125rem] text-[var(--ink)] transition-colors hover:border-[var(--accent-line)] hover:text-[var(--accent)]';
