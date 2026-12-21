import { useEffect, useRef, useState } from 'react';
import { ArrowRight, FileText, HelpCircle, Layers, Loader2, MessageCircle, Send, Sparkles } from 'lucide-react';
import { starterPrompts } from '../../lib/tutor';
import { chatWithContext } from '../../services/ai';
import MarkdownView from '../notes/MarkdownView';
import Banner from '../ui/Banner';
import CocoSprite from '../coco/CocoSprite';
import type { ChatMessage } from '../../types';

interface TutorViewProps {
  title: string;
  summary: string;
  history: ChatMessage[];
  onHistoryChange: (history: ChatMessage[]) => void;
  /** With Coco on, the tutor speaks as Coco. */
  coco?: boolean;
  /** What the tutor answers from, for the side panel. */
  sources?: { sections: number; cards: number; questions: number };
}

/** Who is answering: Coco's face, or the tutor's tile. */
function Avatar({ coco, thinking = false }: { coco: boolean; thinking?: boolean }) {
  return (
    <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-[var(--green-wash)] text-[var(--green-ink)]">
      {coco ? (
        <CocoSprite mood={thinking ? 'thinking' : 'idle'} size={26} animated={thinking} />
      ) : (
        <MessageCircle size={17} />
      )}
    </span>
  );
}

function TutorMessage({
  coco,
  thinking,
  children,
}: {
  coco: boolean;
  thinking?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <Avatar coco={coco} thinking={thinking} />
      <div className="min-w-0 flex-1">
        <span className="text-[0.8125rem] text-[var(--ink)]">{coco ? 'Coco' : 'CocoTutor'}</span>
        <div className="mt-2 rounded-[14px] rounded-tl-[4px] border border-[var(--rule)] bg-[var(--paper)] px-4 py-3 text-sm leading-[1.65]">
          {children}
        </div>
      </div>
    </div>
  );
}

const MAX_COMPOSER_PX = 160;

export default function TutorView({
  title,
  summary,
  history,
  onHistoryChange,
  coco = false,
  sources,
}: TutorViewProps) {
  const [chat, setChat] = useState<ChatMessage[]>(history);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const log = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  // Adopt history only when the thread is actually a different one; a reply we
  // just sent comes back as a new array and must not clobber local state.
  useEffect(() => {
    setChat(current => (current.length >= history.length ? current : history));
  }, [history]);

  /**
   * Scrolls the message log only — never `scrollIntoView`, which walks up and
   * moves ancestor scrollers too.
   */
  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat, busy]);

  // Grow the composer with its content, up to a cap, then let it scroll.
  useEffect(() => {
    const el = composer.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_COMPOSER_PX)}px`;
  }, [draft]);

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || busy) return;

    setDraft('');
    setError(null);
    const next: ChatMessage[] = [...chat, { role: 'user', text: message }];
    setChat(next);
    setBusy(true);

    try {
      const reply = await chatWithContext(message, summary, next);
      const final: ChatMessage[] = [...next, { role: 'model', text: reply }];
      setChat(final);
      onHistoryChange(final);
    } catch (e) {
      // Keep the question on screen and put the text back so it can be resent.
      setChat(chat);
      setDraft(message);
      setError(e instanceof Error ? e.message : 'Could not reach the tutor.');
    } finally {
      setBusy(false);
    }
  };

  const starters = starterPrompts(summary, title);
  const ready = draft.trim().length > 0 && !busy;

  const prompts = [
    [Sparkles, 'var(--accent-wash)', 'var(--accent)'],
    [Sparkles, 'var(--yellow-wash)', 'var(--yellow-ink)'],
    [Sparkles, 'var(--purple-wash)', 'var(--purple-ink)'],
    [Sparkles, 'var(--green-wash)', 'var(--green-ink)'],
  ] as const;

  return (
    <div className="h-full px-4 pt-1 sm:px-8 md:px-11 pb-safe [--pb-base:1.5rem]">
      <div className="grid h-full gap-5 xl:grid-cols-[minmax(0,1fr)_23.375rem]">
        {/* The conversation */}
        <section className="flex min-h-0 flex-col rounded-[20px] border border-[var(--rule)] bg-[var(--paper-2)]">
          <div ref={log} className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 sm:px-6 sm:pt-6">
            <div className="space-y-5 pb-4">
              <TutorMessage coco={coco}>
                <p className="read text-[var(--ink-2)]">
                  Hi! I’ve read all of “{title}”. Ask for a plainer explanation, a worked example,
                  or a harder version of anything in it. Answers come from your notes, not the
                  open web.
                </p>
              </TutorMessage>

              {/* The side panel is not there on a phone, so the starters are. */}
              {chat.length === 0 && (
                <div className="space-y-2 xl:hidden">
                  <p className="label">Try asking</p>
                  {starters.map(prompt => (
                    <button
                      key={prompt}
                      onClick={() => void send(prompt)}
                      className="flex w-full items-center justify-between gap-3 rounded-[12px] border border-[var(--rule)] px-3.5 py-3 text-left text-[0.8125rem] text-[var(--ink)] transition-colors hover:border-[var(--accent-line)]"
                    >
                      {prompt}
                      <ArrowRight size={14} className="shrink-0 text-[var(--ink-3)]" />
                    </button>
                  ))}
                </div>
              )}

              {chat.map((message, i) =>
                message.role === 'user' ? (
                  <div key={i} className="flex justify-end">
                    <p className="read max-w-[80%] whitespace-pre-wrap rounded-[14px] rounded-tr-[4px] bg-[var(--accent-fill)] px-4 py-2.5 text-sm leading-[1.6] text-white">
                      {message.text}
                    </p>
                  </div>
                ) : (
                  <TutorMessage key={i} coco={coco}>
                    <MarkdownView>{message.text}</MarkdownView>
                  </TutorMessage>
                ),
              )}

              {busy && (
                <TutorMessage coco={coco} thinking>
                  <p className="flex items-center gap-2 text-[var(--ink-2)]">
                    <Loader2 size={13} className="animate-spin" />
                    Reading your notes
                  </p>
                </TutorMessage>
              )}
            </div>
          </div>

          <div className="shrink-0 px-5 pb-5 sm:px-6">
            {error && (
              <div className="mb-3">
                <Banner tone="error" onDismiss={() => setError(null)}>
                  {error}
                </Banner>
              </div>
            )}

            <div className="flex items-end gap-2.5 rounded-[14px] border border-[var(--accent-line)] bg-[var(--paper-2)] py-2 pl-4 pr-2 transition-[border-color,box-shadow] duration-150 focus-within:border-[var(--accent)] focus-within:shadow-[0_0_0_3px_var(--accent-wash)]">
              <textarea
                ref={composer}
                rows={1}
                value={draft}
                onChange={e => setDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void send(draft);
                  }
                }}
                placeholder="Ask about your notes…"
                aria-label="Ask the tutor about these notes"
                className="read max-h-40 min-h-[2rem] flex-1 resize-none self-center bg-transparent py-1.5 text-sm leading-6 text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:outline-none"
              />
              <button
                onClick={() => void send(draft)}
                disabled={!ready}
                aria-label="Send message"
                className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px] bg-[var(--accent-fill)] text-white transition-[background-color,opacity,transform] duration-150 hover:bg-[var(--accent-fill-hover)] active:scale-[0.94] disabled:opacity-40"
              >
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              </button>
            </div>
            <p className="mt-2 text-2xs text-[var(--ink-2)]">
              Answers come only from this set’s notes. Check anything important against the study guide.
            </p>
          </div>
        </section>

        {/* Suggestions */}
        <aside className="hidden min-h-0 space-y-5 overflow-y-auto xl:block">
          <div className="rounded-[20px] border border-[var(--rule)] bg-[var(--paper-2)] p-6">
            <h2 className="display text-[1.5625rem] text-[var(--ink)]">Try asking</h2>
            <p className="mt-1 text-sm text-[var(--ink-2)]">Quick ways to go deeper on this set.</p>
            <div className="mt-4 space-y-2">
              {starters.map((prompt, i) => {
                const [Icon, bg, fg] = prompts[i % prompts.length];
                return (
                  <button
                    key={prompt}
                    onClick={() => void send(prompt)}
                    disabled={busy}
                    className="group flex w-full items-center gap-2.5 rounded-[12px] border border-[var(--rule)] p-2.5 pr-3 text-left transition-colors hover:border-[var(--accent-line)] disabled:opacity-60"
                  >
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px]"
                      style={{ background: bg, color: fg }}
                    >
                      <Icon size={14} />
                    </span>
                    <span className="min-w-0 flex-1 text-[0.8125rem] text-[var(--ink)]">{prompt}</span>
                    <ArrowRight
                      size={14}
                      className="shrink-0 text-[var(--ink-3)] transition-transform group-hover:translate-x-0.5"
                    />
                  </button>
                );
              })}
            </div>

            {sources && (
              <>
                <div className="my-5 border-t border-[var(--rule)]" />
                <p className="label">Grounded in</p>
                <ul className="mt-3 space-y-2.5">
                  {(
                    [
                      [FileText, 'Study guide', `${sources.sections} sections`, 'var(--accent-wash)', 'var(--accent)'],
                      [Layers, 'Flashcards', `${sources.cards} cards`, 'var(--purple-wash)', 'var(--purple-ink)'],
                      [HelpCircle, 'Quiz', `${sources.questions} questions`, 'var(--yellow-wash)', 'var(--yellow-ink)'],
                    ] as const
                  ).map(([Icon, name, detail, bg, fg]) => (
                    <li key={name} className="flex items-center gap-2.5 text-sm text-[var(--ink)]">
                      <span
                        className="flex h-[31px] w-[31px] items-center justify-center rounded-[9px]"
                        style={{ background: bg, color: fg }}
                      >
                        <Icon size={15} />
                      </span>
                      <span className="flex-1">{name}</span>
                      <span className="text-[0.8125rem] text-[var(--ink-2)]">{detail}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
