import { useRef, useState } from 'react';
import { useGSAP } from '@gsap/react';
import {
  BookOpen,
  ChevronRight,
  HelpCircle,
  Layers,
  MessageCircle,
  Mic,
  PenLine,
  Sparkles,
  Upload,
} from 'lucide-react';
import { gsap, DUR, EASE, STAGGER, shouldAnimate } from '../../lib/motion';
import Banner from '../ui/Banner';
import BugButton from '../publik/BugButton';
import { PUBLIK } from '../../services/publik';
import Ritual from './Ritual';
import type { ProcessingStatus } from '../../types';

interface IntakeProps {
  onProcess: (content: string | File) => void;
  onLoadDemo: () => void;
  hasSets: boolean;
  status: ProcessingStatus;
}

const ACCEPT = 'audio/*,video/*,.pdf,.docx,.pptx';

export default function Intake({ onProcess, onLoadDemo, hasSets, status }: IntakeProps) {
  const [mode, setMode] = useState<'file' | 'text'>('file');
  const [text, setText] = useState('');
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);

  const busy = status !== 'idle' && status !== 'complete' && status !== 'error';

  useGSAP(
    () => {
      if (busy || !shouldAnimate()) return;
      gsap.from('[data-reveal]', {
        opacity: 0,
        y: 14,
        duration: DUR.slow,
        ease: EASE.out,
        stagger: STAGGER.standard,
      });
    },
    { scope: root, dependencies: [busy] },
  );

  const handleFile = (file: File) => {
    setFileError(null);
    const name = file.name.toLowerCase();
    const supported =
      file.type.startsWith('audio/') ||
      file.type.startsWith('video/') ||
      file.type === 'application/pdf' ||
      name.endsWith('.pdf') ||
      name.endsWith('.docx') ||
      name.endsWith('.pptx');

    if (!supported) {
      setFileError(
        `CocoStudy can't read ${file.name}. Try a PDF, Word (.docx), PowerPoint (.pptx), or an audio recording.`,
      );
      return;
    }
    onProcess(file);
  };

  if (busy) {
    return (
      <div className="flex h-full items-center justify-center overflow-y-auto px-6">
        <Ritual status={status} />
      </div>
    );
  }

  const tools = [
    [BookOpen, 'Study guide', 'Review the key ideas at a glance.', 'var(--accent-wash)', 'var(--accent)'],
    [Layers, 'Flashcards', 'Review on a spaced repetition schedule.', 'var(--purple-wash)', 'var(--purple-ink)'],
    [HelpCircle, 'Quizzes', 'Check what you remember.', 'var(--yellow-wash)', 'var(--yellow-ink)'],
    [MessageCircle, 'AI tutor', 'Ask questions about your material.', 'var(--green-wash)', 'var(--green-ink)'],
  ] as const;

  return (
    <div ref={root} className="flex h-full flex-col">
      {/* The workspace bar, the same one a study set opens under. */}
      <header className="flex h-[60px] shrink-0 sm:h-[68px] items-center gap-2.5 border-b border-[var(--rule)] bg-[var(--paper-2)] pl-16 pr-4 text-[0.8125rem] sm:pr-6 md:px-11">
        {/* On a phone the bar is the app's own: its name, where the sidebar would show it. */}
        <span className="flex items-center gap-2 sm:hidden">
          <img src="/mark.png" alt="" className="h-8 w-8 shrink-0" />
          <span className="display text-[1.25rem] leading-none text-[var(--ink)]">CocoStudy</span>
        </span>
        <span className="hidden text-[var(--ink-2)] sm:inline">Workspace</span>
        <ChevronRight size={13} className="hidden text-[var(--ink-3)] sm:block" />
        <span className="hidden truncate text-[var(--ink)] sm:inline">New study set</span>
        {PUBLIK && <BugButton page="start" />}
      </header>

      <div className="pb-safe [--pb-base:3rem] min-h-0 flex-1 overflow-y-auto px-4 pt-6 sm:px-8 md:px-11 md:pt-8">
        <div className="space-y-6">
          {/* Hero — the thesis */}
          <header
            data-reveal
            className="relative overflow-hidden rounded-[22px] bg-[var(--hero)] px-6 py-9 sm:px-12 sm:py-11"
          >
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 hidden w-[48%] lg:block">
              {[266, 338, 410].map((d, i) => (
                <span
                  key={d}
                  className="absolute rounded-full border border-[#b0c2ff]"
                  style={{ width: d, height: d, right: 90 - d / 2 + 60, top: 150 - d / 2, opacity: 0.45 - i * 0.1 }}
                />
              ))}
              {/* A study guide and a flashcard, the two things a set turns into. */}
              <div className="absolute right-[10.5rem] top-10 w-56 -rotate-[7deg] rounded-[15px] bg-[#dce6ff] p-4">
                <span className="text-[0.625rem] uppercase tracking-[0.12em] text-[#2344b4]">Study guide</span>
                {[160, 112, 143].map(w => (
                  <span key={w} className="mt-2.5 block h-1 rounded-full bg-[#a6baf6]" style={{ width: w }} />
                ))}
              </div>
              <div className="absolute right-12 top-[6.5rem] w-[17rem] rotate-[5deg] rounded-[16px] bg-white px-5 py-4 shadow-[0_16px_40px_rgba(8,20,80,0.25)]">
                <div className="flex justify-between">
                  <span className="text-[0.625rem] uppercase tracking-[0.12em] text-[#2344b4]">Example flashcard</span>
                  <span className="read text-[0.625rem] font-semibold text-[#53617e]">01 / 10</span>
                </div>
                <p className="display mt-2 text-[1.375rem] leading-[1.05] text-[#152044]">
                  What is spaced
                  <br />
                  repetition?
                </p>
                <span className="mt-2.5 inline-block rounded-[8px] bg-[#edf2ff] px-2 py-1 text-[0.6875rem] text-[#2344b4]">
                  Reveal answer
                </span>
              </div>
            </div>

            <div className="relative max-w-[30rem]">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.13] px-3 py-1 text-2xs uppercase tracking-[0.12em] text-white">
                <Sparkles size={13} className="text-[var(--hero-mark)]" />
                AI study companion
              </span>
              <h2 className="display display-xl mt-4 text-[2.75rem] leading-[1.02] text-white sm:text-[3.4375rem]">
                Read it once.
                <br />
                <span className="text-[var(--hero-mark)]">Know it for good.</span>
              </h2>
              <p className="mt-4 max-w-[28.75rem] text-base leading-relaxed text-[var(--hero-ink)]">
                Turn notes, slides, or lecture recordings into study guides, flashcards, and quizzes.
              </p>

              {!hasSets && (
                <button
                  onClick={onLoadDemo}
                  className="mt-6 inline-flex items-center gap-2 rounded-[10px] bg-white px-4 py-2.5 text-[0.8125rem] text-[var(--accent)] transition-transform duration-150 hover:-translate-y-px active:scale-[0.98]"
                >
                  <Sparkles size={14} />
                  Open the demo set — no API key needed
                </button>
              )}
            </div>
            {/* How a set comes together, in the room between the words and the cards. */}
            <ol
              aria-label="How it works"
              className="absolute left-[40%] top-1/2 hidden w-[16.5rem] -translate-y-1/2 min-[1720px]:block"
            >
              <span
                aria-hidden="true"
                className="absolute bottom-7 left-[1.4rem] top-7 border-l border-dashed border-white/30"
              />
              {(
                [
                  [Upload, 'Drop in your material', 'Notes, slides or a recording'],
                  [BookOpen, 'Get a study guide', 'Summary, outline and glossary'],
                  [Layers, 'Review at the right time', 'Cards come back as you forget'],
                ] as const
              ).map(([Icon, name, line], i) => (
                <li
                  key={name}
                  className={`relative flex items-center gap-3 rounded-[14px] border border-white/15 bg-white/[0.09] px-3 py-2.5 backdrop-blur-sm ${
                    i ? 'mt-3' : ''
                  } ${i === 1 ? 'translate-x-5' : ''}`}
                >
                  <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] bg-[var(--hero-mark)] text-[#183bbc]">
                    <Icon size={15} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[0.8125rem] text-white">{name}</span>
                    <span className="block text-[0.6875rem] text-[var(--hero-ink)]">{line}</span>
                  </span>
                </li>
              ))}
            </ol>
          </header>

          <div data-reveal className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_23.375rem]">
            {/* Add study material */}
            <section className="rounded-[20px] border border-[var(--rule)] bg-[var(--paper-2)] p-5 sm:p-6">
              <h2 className="display text-[1.5625rem] text-[var(--ink)]">Add study material</h2>
              <p className="mt-1 text-sm text-[var(--ink-2)]">
                Upload a file or paste your notes to get started.
              </p>

              <div className="mt-4 inline-flex gap-1 rounded-[11px] bg-[var(--paper-3)] p-1" role="tablist">
                {(
                  [
                    ['file', 'Upload a file', Upload],
                    ['text', 'Paste text', PenLine],
                  ] as const
                ).map(([value, label, Icon]) => (
                  <button
                    key={value}
                    onClick={() => setMode(value)}
                    aria-pressed={mode === value}
                    className={`flex items-center gap-2 rounded-[8px] border px-3 py-1.5 text-[0.8125rem] transition-colors duration-150 ${
                      mode === value
                        ? 'border-[var(--rule)] bg-[var(--paper-2)] text-[var(--accent)]'
                        : 'border-transparent text-[var(--ink-2)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <Icon size={15} />
                    {label}
                  </button>
                ))}
              </div>

              <div className="mt-4">
                {mode === 'file' ? (
                  <>
                    <div
                      onDragEnter={e => {
                        e.preventDefault();
                        setDragging(true);
                      }}
                      onDragOver={e => e.preventDefault()}
                      onDragLeave={e => {
                        e.preventDefault();
                        setDragging(false);
                      }}
                      onDrop={e => {
                        e.preventDefault();
                        setDragging(false);
                        const file = e.dataTransfer.files?.[0];
                        if (file) handleFile(file);
                      }}
                      onClick={() => fileInput.current?.click()}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          fileInput.current?.click();
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      aria-label="Choose a file to upload, or drop one here"
                      className={`flex cursor-pointer flex-col items-center rounded-[15px] border border-dashed px-5 py-10 text-center transition-colors duration-150 sm:py-12 ${
                        dragging
                          ? 'border-[var(--accent)] bg-[var(--accent-wash)]'
                          : 'border-[var(--accent-line)] bg-[color-mix(in_srgb,var(--accent-wash)_45%,var(--paper-2))] hover:bg-[var(--accent-wash)]'
                      }`}
                    >
                      <input
                        ref={fileInput}
                        type="file"
                        accept={ACCEPT}
                        className="hidden"
                        onChange={e => {
                          const file = e.target.files?.[0];
                          if (file) handleFile(file);
                          e.target.value = '';
                        }}
                      />

                      <span className="flex h-10 w-10 items-center justify-center rounded-[11px] bg-[var(--accent-wash)] text-[var(--accent)]">
                        <Upload size={20} />
                      </span>

                      {/* A finger cannot drag a file in, so a touch screen is asked
                          for the one gesture it does have. */}
                      <p className="mt-3 text-base text-[var(--ink)]">
                        {dragging ? (
                          'Let go to add it'
                        ) : (
                          <>
                            <span className="pointer-coarse:hidden">Drag and drop a file here</span>
                            <span className="hidden pointer-coarse:inline">Tap to choose a file</span>
                          </>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--ink-2)]">
                        <span className="pointer-coarse:hidden">or select a file from your device</span>
                        <span className="hidden pointer-coarse:inline">from the files on your phone</span>
                      </p>

                      <span className="mt-3 rounded-[9px] bg-[var(--accent-fill)] px-4 py-2 text-[0.8125rem] text-white">
                        Choose file
                      </span>

                      <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                        {['PDF', 'DOCX', 'PPTX', 'MP3', 'M4A', 'MP4'].map(ext => (
                          <span key={ext} className="rounded-[5px] bg-[var(--paper-3)] px-1.5 py-0.5 text-[0.625rem] text-[var(--ink-2)]">
                            {ext}
                          </span>
                        ))}
                      </div>
                    </div>

                    {fileError && (
                      <div className="mt-4">
                        <Banner tone="error" onDismiss={() => setFileError(null)}>
                          {fileError}
                        </Banner>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <label htmlFor="paste" className="sr-only">
                      Your notes
                    </label>
                    <textarea
                      id="paste"
                      value={text}
                      onChange={e => setText(e.target.value)}
                      placeholder="Paste anything you need to learn. Markdown works."
                      className="read h-56 w-full resize-none rounded-[15px] border border-[var(--rule)] bg-[var(--paper)] p-4 text-sm leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <div className="mt-3 flex items-center justify-between">
                      <span className="numeral text-xs text-[var(--ink-2)]">
                        {text.trim() ? `${text.trim().split(/\s+/).length} words` : 'Empty'}
                      </span>
                      <button
                        onClick={() => text.trim() && onProcess(text)}
                        disabled={!text.trim()}
                        className="h-11 rounded-[10px] bg-[var(--accent-fill)] px-5 text-[0.8125rem] text-white transition-[background-color,transform] duration-150 hover:bg-[var(--accent-fill-hover)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 sm:h-10"
                      >
                        Make a study set
                      </button>
                    </div>
                  </>
                )}
              </div>
            </section>

            {/* What a set turns into */}
            <section className="rounded-[20px] border border-[var(--rule)] bg-[var(--paper-2)] p-5 sm:p-6">
              <h2 className="display text-[1.5625rem] text-[var(--ink)]">What you’ll get</h2>
              <p className="mt-1 text-sm text-[var(--ink-2)]">Four ways to work with your material.</p>
              <ul className="mt-5 space-y-4">
                {tools.map(([Icon, name, line, bg, fg]) => (
                  <li key={name} className="flex items-center gap-3">
                    <span
                      className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[10px]"
                      style={{ background: bg, color: fg }}
                    >
                      <Icon size={18} />
                    </span>
                    <span>
                      <span className="block text-sm text-[var(--ink)]">{name}</span>
                      <span className="block text-xs text-[var(--ink-2)]">{line}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <p data-reveal className="flex items-center gap-2 text-xs text-[var(--ink-2)]">
            <Mic size={14} />
            Recording directly in CocoStudy is coming.
          </p>
        </div>
      </div>
    </div>
  );
}
