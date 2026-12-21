import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  Eye,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Loader2,
  MessageCircle,
  PenLine,
  Save,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { getBlobUrl, putBlob } from '../../lib/db';
import { slugify, stickyOffset } from '../../lib/anchors';
import { shouldAnimate } from '../../lib/motion';
import { generateStudyImage } from '../../services/ai';
import MarkdownView from './MarkdownView';
import RichEditor from './RichEditor';
import Banner from '../ui/Banner';
import MasteryBar from '../ui/MasteryBar';
import { cardMastery, setMastery } from '../../lib/mastery';
import { isDue } from '../../lib/srs';
import {
  firstSentence,
  glossaryTerms,
  listItems,
  matchSubsection,
  plainText,
  readingMinutes,
  splitHeadline,
  subsections,
} from '../../lib/guide';
import type { StudyTab } from '../../lib/coco';
import type { StudySet } from '../../types';

interface NotesViewProps {
  set: StudySet;
  onUpdateSet: (set: StudySet) => void;
  /** Moves the set to another of its views — the cards, the quiz, the tutor. */
  onOpenTab?: (tab: StudyTab) => void;
}

/** What a section is, read from its title. */
type SectionKind = 'summary' | 'objectives' | 'outline' | 'glossary' | 'other';

function kindOf(title: string): SectionKind {
  const t = title.toLowerCase();
  if (/summary|overview/.test(t)) return 'summary';
  if (/objective|goal/.test(t)) return 'objectives';
  if (/^outline|contents/.test(t)) return 'outline';
  if (/glossary|key terms|definitions/.test(t)) return 'glossary';
  return 'other';
}

/** The small caps line over each section card. */
function eyebrowFor(title: string, index: number): string {
  const t = title.toLowerCase();
  if (/objective/.test(t)) return 'By the end you can';
  if (/^outline/.test(t)) return 'How the guide flows';
  if (/glossary|key terms/.test(t)) return 'Key terms';
  if (/detailed|notes/.test(t)) return 'In depth';
  if (/plan/.test(t)) return 'What to do next';
  if (/practice|question/.test(t)) return 'Test yourself';
  if (/takeaway/.test(t)) return 'Remember this';
  return `Section ${String(index + 1).padStart(2, '0')}`;
}

/** The four tints the glossary cards cycle through, each with its own ink. */
/** One hue per glossary term, ordered so no two neighbours look alike. The
 * wash and the ink are mixed against the theme, so both work in dark mode. */
const TERM_HUES = [
  '#2045CB', // blue
  '#D64B86', // pink
  '#D9930B', // amber
  '#0E9AA7', // teal
  '#7A4FD0', // purple
  '#E5672A', // orange
  '#2F9E5B', // green
  '#D9443B', // red
  '#4A86E8', // sky
  '#8A9A1B', // olive
] as const;

const card =
  'scroll-mt-6 rounded-[20px] border border-[var(--rule)] bg-[var(--paper-2)] p-5 sm:p-6';

/** Which objectives have been ticked, kept per set in this browser. */
function useObjectiveChecks(setId: string) {
  const key = `cocostudy_objectives_${setId}`;
  const [done, setDone] = useState<number[]>([]);
  useEffect(() => {
    try {
      setDone(JSON.parse(localStorage.getItem(key) ?? '[]'));
    } catch {
      setDone([]);
    }
  }, [key]);
  const toggle = (i: number) =>
    setDone(current => {
      const next = current.includes(i) ? current.filter(n => n !== i) : [...current, i];
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Private mode: the ticks just do not outlive the session.
      }
      return next;
    });
  return [done, toggle] as const;
}

interface NoteSection {
  id: string;
  title: string;
  content: string;
}

interface ParsedNote {
  title: string;
  lead: string;
  sections: NoteSection[];
}

/**
 * Splits notes markdown into document header, lead paragraph, and collapsible H2 sections.
 */
function parseNoteSections(markdown: string, fallbackTitle: string): ParsedNote {
  const lines = markdown.split(/\r?\n/);
  let title = '';
  const leadLines: string[] = [];
  const sections: NoteSection[] = [];

  let currentSection: { title: string; lines: string[] } | null = null;
  let inLead = true;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Top-level title (# Title)
    const h1Match = line.match(/^#[ \t]+(.*)$/);
    if (h1Match && !title) {
      title = h1Match[1].trim();
      continue;
    }

    // Section title (## Section)
    const h2Match = line.match(/^##[ \t]+(.*)$/);
    if (h2Match) {
      inLead = false;
      if (currentSection) {
        sections.push({
          id: slugify(currentSection.title) || `section-${sections.length}`,
          title: currentSection.title,
          content: currentSection.lines.join('\n').trim(),
        });
      }
      currentSection = {
        title: h2Match[1].trim(),
        lines: [],
      };
      continue;
    }

    if (inLead) {
      leadLines.push(line);
    } else if (currentSection) {
      currentSection.lines.push(line);
    } else {
      leadLines.push(line);
    }
  }

  if (currentSection) {
    sections.push({
      id: slugify(currentSection.title) || `section-${sections.length}`,
      title: currentSection.title,
      content: currentSection.lines.join('\n').trim(),
    });
  }

  return {
    title: title || fallbackTitle,
    lead: leadLines.join('\n').trim(),
    sections,
  };
}

export default function NotesView({ set, onUpdateSet, onOpenTab }: NotesViewProps) {
  const [editing, setEditing] = useState(false);
  const [editTab, setEditTab] = useState<'write' | 'preview'>('write');
  const [titleDraft, setTitleDraft] = useState('');
  const [bodyDraft, setBodyDraft] = useState('');
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set());
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);


  const scrollContainer = useRef<HTMLDivElement>(null);


  const { title, lead, sections } = useMemo(
    () => parseNoteSections(set.summary, set.title),
    [set.summary, set.title],
  );

  useEffect(() => {
    setEditing(false);
    setCollapsedSections(new Set());
    if (sections.length > 0) {
      setActiveSectionId(sections[0].id);
    }
  }, [set.id, set.summary, sections]);

  // Blob keys resolve to object URLs for rendering, and are revoked on unmount.
  useEffect(() => {
    let created: string[] = [];
    let cancelled = false;

    Promise.all(set.images.map(getBlobUrl)).then(urls => {
      const resolved = urls.filter((u): u is string => Boolean(u));
      if (cancelled) {
        resolved.forEach(URL.revokeObjectURL);
        return;
      }
      created = resolved;
      setImageUrls(resolved);
    });

    return () => {
      cancelled = true;
      created.forEach(URL.revokeObjectURL);
    };
  }, [set.images]);

  // Scroll spy to update active outline item
  useEffect(() => {
    const pane = scrollContainer.current;
    if (!pane || sections.length === 0) return;

    const handleScroll = () => {
      const paneTop = pane.getBoundingClientRect().top;
      let currentId = sections[0].id;

      for (const section of sections) {
        const el = document.getElementById(section.id);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top - paneTop <= 120) {
            currentId = section.id;
          }
        }
      }
      setActiveSectionId(currentId);
    };

    pane.addEventListener('scroll', handleScroll, { passive: true });
    return () => pane.removeEventListener('scroll', handleScroll);
  }, [sections]);

  const toggleSection = (id: string) => {
    setCollapsedSections(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const scrollToSection = (id: string) => {
    // Ensure section is open
    setCollapsedSections(prev => {
      if (prev.has(id)) {
        const next = new Set(prev);
        next.delete(id);
        return next;
      }
      return prev;
    });
    setActiveSectionId(id);

    requestAnimationFrame(() => {
      const el = document.getElementById(id);
      const pane = scrollContainer.current;
      if (el && pane) {
        const top = el.getBoundingClientRect().top - pane.getBoundingClientRect().top;
        pane.scrollTo({
          top: pane.scrollTop + top - 24 - stickyOffset(pane),
          behavior: shouldAnimate() ? 'smooth' : 'auto',
        });

        if (shouldAnimate()) {
          el.classList.remove('struck');
          void el.offsetWidth;
          el.classList.add('struck');
          el.addEventListener('animationend', () => el.classList.remove('struck'), {
            once: true,
          });
        }
      }
    });
  };

  const visualise = async () => {
    if (imageBusy) return;
    setImageBusy(true);
    setImageError(null);
    try {
      const blob = await generateStudyImage(set.title);
      if (!blob) {
        setImageError('Gemini returned no image. Try again.');
        return;
      }
      onUpdateSet({ ...set, images: [...set.images, await putBlob(blob)] });
    } catch (e) {
      setImageError(e instanceof Error ? e.message : 'Could not draw a visual.');
    } finally {
      setImageBusy(false);
    }
  };

  const startEditing = () => {
    const match = /^#[ \t]+(.*)$/m.exec(set.summary);
    const extractedTitle = match?.[1]?.trim() || set.title || title;
    const extractedBody = set.summary.replace(/^#[ \t]+.*(\r?\n)*/m, '').trim();
    setTitleDraft(extractedTitle);
    setBodyDraft(extractedBody);
    setEditTab('write');
    setEditing(true);
  };

  const handleSave = () => {
    const finalTitle = titleDraft.trim() || 'Untitled Note';
    const finalSummary = bodyDraft.trim() ? `# ${finalTitle}\n\n${bodyDraft.trim()}` : `# ${finalTitle}`;
    onUpdateSet({ ...set, summary: finalSummary, title: finalTitle });
    setEditing(false);
  };

  const handleCancel = () => {
    setEditing(false);
  };

  useEffect(() => {
    if (!editing) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleSave();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editing, titleDraft, bodyDraft, set]);




  const wordCount = useMemo(() => {
    const text = `${titleDraft} ${bodyDraft}`.trim();
    return text ? text.split(/\s+/).filter(Boolean).length : 0;
  }, [titleDraft, bodyDraft]);

  const charCount = useMemo(() => {
    return `${titleDraft}\n\n${bodyDraft}`.trim().length;
  }, [titleDraft, bodyDraft]);

  const toolButton =
    'flex h-8 items-center justify-center gap-1.5 rounded-[8px] border border-[var(--rule)] px-2.5 text-xs text-[var(--ink)] transition-colors duration-150 hover:border-[var(--accent-line)] hover:text-[var(--accent)] disabled:opacity-50 active:scale-[0.98]';

  const [checked, toggleObjective] = useObjectiveChecks(set.id);

  // The pieces the guide is drawn from.
  const summarySection = sections.find(sec => kindOf(sec.title) === 'summary');
  const objectiveCount = listItems(sections.find(sec => kindOf(sec.title) === 'objectives')?.content ?? '').length;
  const detail = subsections(sections.map(sec => sec.content).join('\n'));
  const minutes = readingMinutes(set.summary);
  const [headLead, headMark] = splitHeadline(lead || firstSentence(summarySection?.content ?? '') || title);

  const counts = { pink: 0, yellow: 0, green: 0, none: 0 };
  for (const c of set.flashcards) counts[cardMastery(c.srs).ink] += 1;
  const mastered = Math.round(setMastery(set.flashcards) * 100);
  const due = set.flashcards.filter(c => isDue(c.srs, new Date())).length;
  const activeIndex = Math.max(0, sections.findIndex(sec => sec.id === activeSectionId));

  /** Scrolls the pane to an element, the way the outline does. */
  const scrollToElement = (el: HTMLElement) => {
    const pane = scrollContainer.current;
    if (!pane) return;
    const top = el.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    pane.scrollTo({
      top: pane.scrollTop + top - 24 - stickyOffset(pane),
      behavior: shouldAnimate() ? 'smooth' : 'auto',
    });
  };

  /** An outline step opens on the matching part of the detailed notes. */
  const jumpToPart = (partTitle: string) => {
    const pane = scrollContainer.current;
    const owner = sections.find(sec => subsections(sec.content).some(p => p.title === partTitle));
    if (owner) {
      setCollapsedSections(prev => {
        if (!prev.has(owner.id)) return prev;
        const next = new Set(prev);
        next.delete(owner.id);
        return next;
      });
    }
    requestAnimationFrame(() => {
      const heading = [...(pane?.querySelectorAll<HTMLElement>('h3') ?? [])].find(
        h => h.textContent?.trim() === partTitle,
      );
      if (heading) scrollToElement(heading);
    });
  };

  function renderSection(section: NoteSection, index: number) {
    const kind = kindOf(section.title);

    if (kind === 'summary') {
      return (
        <section
          key={section.id}
          id={section.id}
          className="relative scroll-mt-6 overflow-hidden rounded-[22px] bg-[var(--hero)] p-6 sm:p-8"
        >
          {/* The orbit motif from the home screen, kept out of the reading line. */}
          <div aria-hidden="true" className="pointer-events-none absolute -right-36 -top-60 hidden sm:block">
            {[300, 420, 540].map((d, i) => (
              <span
                key={d}
                className="absolute rounded-full border border-[#b0c2ff]"
                style={{
                  width: d,
                  height: d,
                  left: -d / 2 + 270,
                  top: -d / 2 + 270,
                  opacity: [0.35, 0.25, 0.18][i],
                }}
              />
            ))}
          </div>

          <div className="relative flex items-center gap-12">
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.13] px-3 py-1 text-2xs uppercase tracking-[0.12em] text-white">
              <Sparkles size={13} className="text-[var(--hero-mark)]" />
              {section.title}
            </span>

            <h2 className="display mt-4 max-w-[36rem] text-[1.375rem] leading-[1.2] text-white sm:text-[2.125rem] sm:leading-[1.18]">
              {headLead}
              <span className="text-[var(--hero-mark)]">{headMark}</span>
            </h2>

            <div className="read mt-4 max-w-[38rem] text-[0.9375rem] leading-[1.7] text-[var(--hero-ink)] [&_*]:!text-[var(--hero-ink)] [&_strong]:!text-white">
              <MarkdownView>{section.content}</MarkdownView>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              {[
                [Clock, `${minutes} min read`],
                ...(objectiveCount ? [[Target, `${objectiveCount} objectives`] as const] : []),
                [Layers, `${set.flashcards.length} flashcards`],
              ].map(([Icon, text]) => (
                <span
                  key={text as string}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.13] px-2.5 py-1 text-xs text-white"
                >
                  <Icon size={13} />
                  {text as string}
                </span>
              ))}
            </div>
          </div>
          <MemoryCurve mastered={mastered} due={due} learning={counts.pink} />
          </div>
        </section>
      );
    }

    const heading = (right?: React.ReactNode, toggle = false) => {
      const isOpen = !collapsedSections.has(section.id);
      return (
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="label">{eyebrowFor(section.title, index)}</p>
            <h2 className="display mt-1 text-[1.625rem] leading-tight tracking-[-0.015em] text-[var(--ink)]">
              {section.title}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {right}
            {toggle && (
              <button
                onClick={() => toggleSection(section.id)}
                aria-expanded={isOpen}
                aria-label={isOpen ? `Collapse ${section.title}` : `Expand ${section.title}`}
                className="flex h-8 w-8 items-center justify-center rounded-[8px] text-[var(--ink-3)] transition-colors hover:bg-[var(--paper-3)] hover:text-[var(--ink)]"
              >
                {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </button>
            )}
          </div>
        </div>
      );
    };

    if (kind === 'objectives') {
      const items = listItems(section.content);
      if (items.length > 0) {
        const doneCount = items.filter((_, i) => checked.includes(i)).length;
        return (
          <section key={section.id} id={section.id} className={card}>
            {heading(
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--green-wash)] px-2.5 py-1 text-xs text-[var(--green-ink)]">
                <Check size={13} />
                {doneCount} of {items.length} done
              </span>,
            )}
            <ul className="mt-5 space-y-2.5">
              {items.map((item, i) => {
                const done = checked.includes(i);
                return (
                  <li key={i}>
                    <button
                      onClick={() => toggleObjective(i)}
                      aria-pressed={done}
                      className={`flex w-full items-center gap-3.5 rounded-[14px] border px-3.5 py-3 text-left transition-colors duration-150 ${
                        done
                          ? 'border-[color-mix(in_srgb,var(--green)_45%,transparent)] bg-[var(--green-wash)]'
                          : 'border-[var(--rule)] bg-[var(--paper)] hover:border-[var(--accent-line)]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs ${
                          done ? 'bg-[var(--green-ink)] text-white' : 'bg-[var(--paper-2)] text-[var(--accent)]'
                        }`}
                      >
                        {done ? <Check size={14} strokeWidth={2.5} /> : String(i + 1).padStart(2, '0')}
                      </span>
                      <span className={`text-sm leading-snug ${done ? 'text-[var(--green-ink)]' : 'text-[var(--ink)]'}`}>
                        {item}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      }
    }

    if (kind === 'outline') {
      const items = listItems(section.content);
      if (items.length > 0) {
        return (
          <section key={section.id} id={section.id} className={card}>
            {heading(<span className="text-[0.8125rem] text-[var(--ink-2)]">{items.length} parts</span>)}
            <ol className="mt-5">
              {items.map((item, i) => {
                const part = matchSubsection(item, detail);
                const last = i === items.length - 1;
                return (
                  <li key={i} className="flex gap-4">
                    <div className="flex flex-col items-center">
                      <span
                        className={`flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full text-xs ${
                          i === 0 ? 'bg-[var(--accent-fill)] text-white' : 'bg-[var(--accent-wash)] text-[var(--accent)]'
                        }`}
                      >
                        {i + 1}
                      </span>
                      {!last && <span aria-hidden="true" className="w-0.5 flex-1 bg-[var(--rule)]" />}
                    </div>
                    <div className={`min-w-0 flex-1 pt-1 ${last ? '' : 'pb-5'}`}>
                      <div className="flex items-baseline justify-between gap-3">
                        {part ? (
                          <button
                            onClick={() => jumpToPart(part.title)}
                            className="text-left text-base text-[var(--ink)] transition-colors hover:text-[var(--accent)]"
                          >
                            {item}
                          </button>
                        ) : (
                          <span className="text-base text-[var(--ink)]">{item}</span>
                        )}
                        {part && (
                          <span className="shrink-0 text-xs text-[var(--ink-2)]">
                            {readingMinutes(part.content)} min
                          </span>
                        )}
                      </div>
                      {part && firstSentence(part.content) && (
                        <p className="read mt-0.5 text-[0.8125rem] leading-[1.55] text-[var(--ink-2)]">
                          {firstSentence(part.content)}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      }
    }

    if (kind === 'glossary') {
      const terms = glossaryTerms(section.content);
      if (terms.length >= 2) {
        return (
          <section key={section.id} id={section.id} className={card}>
            {heading()}
            <dl className="mt-5 grid gap-3 sm:grid-cols-2">
              {terms.map(({ term, definition }, i) => {
                const hue = TERM_HUES[i % TERM_HUES.length];
                return (
                  <div
                    key={term}
                    className="relative overflow-hidden rounded-[14px] border py-3.5 pl-5 pr-4"
                    style={{
                      background: `color-mix(in srgb, ${hue} 11%, var(--paper-2))`,
                      borderColor: `color-mix(in srgb, ${hue} 22%, var(--paper-2))`,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-3 left-2 w-[3px] rounded-full"
                      style={{ background: hue }}
                    />
                    <dt className="text-[0.9375rem]" style={{ color: `color-mix(in srgb, ${hue} 72%, var(--ink))` }}>
                      {term}
                    </dt>
                    <dd className="read mt-1 text-[0.8125rem] leading-[1.55] text-[var(--ink-2)]">
                      {definition.charAt(0).toUpperCase() + definition.slice(1)}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        );
      }
    }

    const isOpen = !collapsedSections.has(section.id);
    return (
      <section key={section.id} id={section.id} className={card}>
        {heading(undefined, true)}
        {isOpen && (
          <div className="mt-4 text-[0.9375rem] leading-relaxed">
            <MarkdownView>{section.content}</MarkdownView>
          </div>
        )}
      </section>
    );
  }

  return (
    <div ref={scrollContainer} className="pb-safe [--pb-base:3rem] h-full overflow-y-auto px-4 sm:px-8 md:px-11">
      <div className="w-full pt-1">
        {imageError && (
          <div className="mb-6">
            <Banner tone="error" onDismiss={() => setImageError(null)}>
              {imageError}
            </Banner>
          </div>
        )}

        {!editing ? (
          <div className="flex flex-col items-start gap-5 xl:flex-row">
            {/*
             * The contents, lying down as a row of section chips and pinned to
             * the top of the pane so a jump is always one thumb away. Wide
             * screens get the vertical copy in the side column instead.
             */}
            {sections.length > 0 && (
              <nav
                data-sticky-offset
                aria-label="Table of contents"
                className="no-scrollbar sticky top-0 z-10 -mx-4 flex w-[calc(100%+2rem)] gap-2 overflow-x-auto bg-[var(--paper)] px-4 py-2.5 sm:-mx-8 sm:w-[calc(100%+4rem)] sm:px-8 xl:hidden"
              >
                {sections.map(section => {
                  const isActive = activeSectionId === section.id;
                  return (
                    <button
                      key={section.id}
                      onClick={() => scrollToSection(section.id)}
                      className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-[0.8125rem] transition-colors duration-150 ${
                        isActive
                          ? 'border-transparent bg-[var(--accent-wash)] text-[var(--accent)]'
                          : 'border-[var(--rule)] bg-[var(--paper-2)] text-[var(--ink)] hover:text-[var(--accent)]'
                      }`}
                    >
                      {section.title}
                    </button>
                  );
                })}
              </nav>
            )}

            {/* The guide */}
            <div className="w-full min-w-0 flex-1 space-y-5">
              {lead && !summarySection && (
                <p className="read text-base leading-relaxed text-[var(--ink-2)] sm:text-lg">
                  {plainText(lead)}
                </p>
              )}

              {sections.length > 0 ? (
                sections.map((section, i) => {
                  const node = renderSection(section, i);
                  // Pictures follow the summary, so the guide still opens on it.
                  return i === 0 && imageUrls.length > 0 ? (
                    <div key={section.id} className="space-y-5">
                      {node}
                      <Gallery urls={imageUrls} title={set.title} />
                    </div>
                  ) : (
                    node
                  );
                })
              ) : (
                <>
                  {imageUrls.length > 0 && <Gallery urls={imageUrls} title={set.title} />}
                  <div className={card}>
                    <MarkdownView>{set.summary}</MarkdownView>
                  </div>
                </>
              )}
            </div>

            {/* The side column: progress, the contents, and a way to the tutor. */}
            <aside className="w-full shrink-0 space-y-5 xl:sticky xl:top-0 xl:w-[23.375rem]">
              <div className={card}>
                <p className="label">Your progress</p>
                <p className="mt-2 flex items-baseline gap-2.5">
                  <span className="display numeral text-[2.75rem] leading-none text-[var(--accent)]">
                    {mastered}%
                  </span>
                  <span className="text-[0.9375rem] text-[var(--ink-2)]">mastered</span>
                </p>
                <MasteryBar cards={set.flashcards} height={8} className="mt-4" />
                <div className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1">
                  {(
                    [
                      [counts.pink, 'learning', 'var(--pink-ink)'],
                      [counts.yellow, 'reviewing', 'var(--yellow-ink)'],
                      [counts.green, 'mastered', 'var(--green-ink)'],
                    ] as const
                  ).map(([n, label, color]) => (
                    <span key={label} className="flex items-center gap-1.5 text-xs text-[var(--ink-2)]">
                      <span className="h-[7px] w-[7px] rounded-full" style={{ background: color }} />
                      {n} {label}
                    </span>
                  ))}
                </div>
                {onOpenTab && (
                  <div className="mt-4 space-y-2.5">
                    <button
                      onClick={() => onOpenTab('cards')}
                      className="flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-[var(--accent-fill)] text-[0.8125rem] text-white transition-colors hover:bg-[var(--accent-fill-hover)]"
                    >
                      {due > 0 ? `Review ${due} due ${due === 1 ? 'card' : 'cards'}` : 'Practise the cards'}
                      <ArrowRight size={15} />
                    </button>
                    <button
                      onClick={() => onOpenTab('quiz')}
                      className="flex h-10 w-full items-center justify-center gap-2 rounded-[10px] border border-[var(--rule)] bg-[var(--paper-2)] text-[0.8125rem] text-[var(--ink)] transition-colors hover:border-[var(--accent-line)] hover:text-[var(--accent)]"
                    >
                      <HelpCircle size={15} className="text-[var(--ink-2)]" />
                      Take the quiz
                    </button>
                  </div>
                )}
              </div>

              <div className={card}>
                <div className="flex items-center justify-between gap-2">
                  <p className="label">On this page</p>
                  <div className="flex gap-1.5">
                    <button onClick={visualise} disabled={imageBusy} className={toolButton}>
                      {imageBusy ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <ImageIcon size={13} className="text-[var(--ink-2)]" />
                      )}
                      Visualise
                    </button>
                    <button onClick={startEditing} className={toolButton}>
                      <Edit3 size={13} className="text-[var(--ink-2)]" />
                      Edit
                    </button>
                  </div>
                </div>

                {sections.length > 0 && (
                  <div className="hidden xl:block">
                    <nav className="mt-3.5 flex flex-col gap-0.5" aria-label="Table of contents">
                      {sections.map((section, i) => {
                        const isActive = activeSectionId === section.id;
                        return (
                          <button
                            key={section.id}
                            onClick={() => scrollToSection(section.id)}
                            aria-current={isActive ? 'true' : undefined}
                            className={`flex items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-sm transition-colors duration-150 ${
                              isActive
                                ? 'bg-[var(--accent-wash)] text-[var(--accent)]'
                                : 'text-[var(--ink)] hover:bg-[var(--paper-3)]'
                            }`}
                          >
                            <span
                              className={`read numeral text-2xs font-semibold ${
                                isActive ? 'text-[var(--accent)]' : 'text-[var(--ink-3)]'
                              }`}
                            >
                              {String(i + 1).padStart(2, '0')}
                            </span>
                            <span className="min-w-0 flex-1 truncate">{section.title}</span>
                            {isActive && <span aria-hidden="true" className="h-[18px] w-[3px] rounded-full bg-[var(--accent-fill)]" />}
                          </button>
                        );
                      })}
                    </nav>
                    <div className="mt-3.5">
                      <div className="h-[5px] overflow-hidden rounded-full bg-[var(--paper-3)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent-fill)] transition-[width] duration-300"
                          style={{ width: `${((activeIndex + 1) / sections.length) * 100}%` }}
                        />
                      </div>
                      <p className="mt-1.5 text-xs text-[var(--ink-2)]">
                        {activeIndex + 1} of {sections.length} sections read
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {onOpenTab && (
                <button
                  onClick={() => onOpenTab('tutor')}
                  className="group flex w-full items-center gap-3 rounded-[18px] border border-[color-mix(in_srgb,var(--green)_40%,transparent)] bg-[var(--green-wash)] p-4 text-left"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--paper-2)] text-[var(--green-ink)]">
                    <MessageCircle size={19} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.9375rem] text-[var(--ink)]">Stuck on something?</span>
                    <span className="block text-xs text-[var(--ink-2)]">Ask the tutor about this guide.</span>
                  </span>
                  <ArrowRight
                    size={16}
                    className="shrink-0 text-[var(--green-ink)] transition-transform group-hover:translate-x-0.5"
                  />
                </button>
              )}
            </aside>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Header Action & Mode Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--rule)] pb-3">
              <div className="flex items-center gap-1 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-0.5">
                <button
                  type="button"
                  onClick={() => setEditTab('write')}
                  className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 font-mono text-2xs font-semibold transition-colors ${
                    editTab === 'write'
                      ? 'bg-[var(--paper-2)] text-[var(--accent)] shadow-xs'
                      : 'text-[var(--ink-3)] hover:text-[var(--ink)]'
                  }`}
                >
                  <PenLine size={12} />
                  Write
                </button>
                <button
                  type="button"
                  onClick={() => setEditTab('preview')}
                  className={`inline-flex items-center gap-1.5 rounded-[10px] px-3 py-1.5 font-mono text-2xs font-semibold transition-colors ${
                    editTab === 'preview'
                      ? 'bg-[var(--paper-2)] text-[var(--accent)] shadow-xs'
                      : 'text-[var(--ink-3)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Eye size={12} />
                  Preview
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCancel}
                  className="flex items-center gap-1.5 rounded-[10px] border border-[var(--rule)] bg-[var(--paper-2)] dark:bg-[var(--paper)] px-3 py-1.5 font-mono text-2xs text-[var(--ink-2)] transition-colors hover:border-[var(--ink)] hover:text-[var(--ink)]"
                >
                  <X size={13} />
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  className="flex items-center gap-1.5 rounded-[10px] bg-[var(--accent-fill)] px-4 py-1.5 font-mono text-2xs font-semibold text-white transition-all hover:bg-[var(--accent-fill-hover)] active:scale-[0.97]"
                >
                  <Save size={13} />
                  Save Notes
                </button>
              </div>
            </div>

            {/* Note Title Input Field */}
            <div>
              <label
                htmlFor="notes-title-input"
                className="block font-mono text-2xs font-bold text-[var(--ink-3)] mb-1.5"
              >
                Note Title
              </label>
              <input
                id="notes-title-input"
                type="text"
                value={titleDraft}
                onChange={e => setTitleDraft(e.target.value)}
                placeholder="Title of your study notes..."
                className="w-full rounded-[14px] border border-[var(--rule)] bg-[var(--paper-2)] px-4 py-2.5 font-bold text-lg sm:text-xl text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--accent)] focus:outline-none transition-colors"
              />
            </div>

            {editTab === 'write' ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="notes-content-textarea"
                    className="block font-mono text-2xs font-bold text-[var(--ink-3)]"
                  >
                    Notes Content
                  </label>
                  <span className="font-mono text-2xs text-[var(--ink-3)]">
                    {wordCount} words · {charCount} chars
                  </span>
                </div>

                {/*
                  * The markdown toolbar and the raw field it drove are gone.
                  * The document is edited as a document now; the editor owns
                  * its own history, so undo and the formatting shortcuts are
                  * the ones every other editor has already taught people.
                  */}
                <RichEditor value={bodyDraft} onChange={setBodyDraft} />

                <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-2xs text-[var(--ink-3)] font-mono">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span><strong className="text-[var(--ink-2)]">-</strong> or <strong className="text-[var(--ink-2)]">*</strong> bullet list</span>
                    <span><strong className="text-[var(--ink-2)]">1.</strong> numbered list</span>
                    <span><strong className="text-[var(--ink-2)]">##</strong> heading</span>
                    <span><strong className="text-[var(--ink-2)]">&gt;</strong> quote</span>
                    <span><strong className="text-[var(--ink-2)]">Ctrl+S</strong> save</span>
                  </div>
                  <span>Tab indent · Shift+Tab outdent</span>
                </div>
              </div>
            ) : (
              /* Live Preview Mode */
              <div className="rounded-[14px] border border-[var(--rule)] bg-[var(--paper-2)] p-6 sm:p-8 min-h-[55vh]">
                <div className="border-b border-[var(--rule)] pb-4 mb-6">
                  <span className="font-mono text-2xs text-[var(--ink-3)] font-semibold">
                    Preview Mode
                  </span>
                  <h1 className="display mt-2 text-2xl sm:text-3xl font-extrabold text-[var(--ink)]">
                    {titleDraft || 'Untitled Note'}
                  </h1>
                </div>

                {bodyDraft.trim() ? (
                  <MarkdownView>{bodyDraft}</MarkdownView>
                ) : (
                  <p className="text-sm italic text-[var(--ink-3)]">No content to preview yet.</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Illustrations the guide has drawn for this set. */
function Gallery({ urls, title }: { urls: string[]; title: string }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {urls.map((url, i) => (
        <figure key={url} className="overflow-hidden rounded-[20px] border border-[var(--rule)] bg-[var(--paper-2)]">
          <img src={url} alt={`Illustration ${i + 1} for ${title}`} className="w-full" />
          <figcaption className="label border-t border-[var(--rule)] px-4 py-2">Generated</figcaption>
        </figure>
      ))}
    </div>
  );
}

/**
 * The idea the whole set is about, drawn: memory fades, each review lifts it
 * back up, and every lift fades a little slower. Only on screens wide enough
 * to leave the summary room to read.
 */
function MemoryCurve({ mastered, due, learning }: { mastered: number; due: number; learning: number }) {
  const reviews = [62, 128, 206];
  return (
    <div aria-hidden="true" className="relative hidden w-[21rem] shrink-0 min-[1500px]:block">
      <div className="rotate-[2.5deg] rounded-[18px] bg-white p-5 shadow-[0_18px_44px_rgba(8,20,80,0.3)]">
        <div className="flex items-center justify-between">
          <span className="text-[0.625rem] uppercase tracking-[0.12em] text-[#2344b4]">Memory strength</span>
          <span className="rounded-full bg-[#e7f5ee] px-2 py-0.5 text-[0.625rem] text-[#346f2c]">{mastered}% mastered</span>
        </div>
        <svg viewBox="0 0 280 120" className="mt-3 w-full">
          <defs>
            <linearGradient id="memory-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2045cb" stopOpacity="0.18" />
              <stop offset="1" stopColor="#2045cb" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[30, 60, 90].map(y => (
            <line key={y} x1="0" x2="280" y1={y} y2={y} stroke="#e0e5f0" strokeDasharray="3 4" />
          ))}
          {reviews.map(x => (
            <line key={x} x1={x} x2={x} y1="12" y2="110" stroke="#a1b4f3" strokeDasharray="2 3" />
          ))}
          <path
            d="M4 14 C 24 50, 40 88, 62 96 L 62 14 C 86 42, 104 70, 128 76 L 128 14 C 156 34, 180 52, 206 56 L 206 14 C 232 24, 256 34, 278 38 L 278 118 L 4 118 Z"
            fill="url(#memory-fill)"
          />
          <path
            d="M4 14 C 24 50, 40 88, 62 96 L 62 14 C 86 42, 104 70, 128 76 L 128 14 C 156 34, 180 52, 206 56 L 206 14 C 232 24, 256 34, 278 38"
            fill="none"
            stroke="#2045cb"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {reviews.map(x => (
            <circle key={x} cx={x} cy="14" r="4.5" fill="#ffffff" stroke="#2045cb" strokeWidth="2.5" />
          ))}
        </svg>
        <div className="mt-1.5 flex justify-between text-[0.625rem] text-[#53617e]">
          <span>Today</span>
          <span>1 day</span>
          <span>3 days</span>
          <span>1 week</span>
          <span>1 month</span>
        </div>
      </div>

      <div className="absolute -bottom-11 -left-10 flex -rotate-[4deg] items-center gap-2.5 rounded-[14px] bg-[#fff2ad] px-3.5 py-2.5 shadow-[0_12px_30px_rgba(8,20,80,0.28)]">
        <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-white/70 text-[#906100]">
          <Layers size={16} />
        </span>
        <span>
          <span className="block text-sm leading-tight text-[#152044]">
            {due > 0 ? `${due} ${due === 1 ? 'card' : 'cards'} due` : 'All caught up'}
          </span>
          <span className="block text-[0.6875rem] text-[#906100]">
            {learning > 0 ? `${learning} still being learned` : 'Review keeps it there'}
          </span>
        </span>
      </div>
    </div>
  );
}
