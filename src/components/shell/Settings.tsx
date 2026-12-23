import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  ChartNoAxesColumn,
  KeyRound,
  ShieldAlert,
  Sparkles,
  Timer,
  Trash2,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import Sheet from '../ui/Sheet';
import Button from '../ui/Button';
import { getAllSets, getBlobsByKey, putBlobAt, putMeta, putSet, resetDb } from '../../lib/db';
import { blobToBase64, buildExport, downloadJson, exportFilename, imageKeys } from '../../lib/export';
import { base64ToBlob, mergeFolders, parseBackup, planMerge } from '../../lib/backup';
import { PUBLIK, forgetSignIn, readStatus, setUsageCounting } from '../../services/publik';
import type { AppMeta, StudySet } from '../../types';

const FOCUS_OPTIONS = [15, 25, 45, 60] as const;
const WIPE_PHRASE = 'DELETE';

interface SettingsProps {
  open: boolean;
  onClose: () => void;
  meta: AppMeta | null;
  onUpdate: (patch: Partial<AppMeta>) => Promise<void>;
  sets: StudySet[];
  /** Called after a restore, so the library reflects it immediately. */
  onRestored?: () => Promise<void> | void;
}

/** A settings group: a tinted icon tile, a title and one line of help. */
function Section({
  icon: Icon,
  tone,
  title,
  description,
  aside,
  children,
}: {
  icon: LucideIcon;
  tone: 'blue' | 'amber' | 'green' | 'grey';
  title: string;
  description: string;
  aside?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const tile = {
    blue: ['var(--accent-wash)', 'var(--accent)'],
    amber: ['var(--yellow-wash)', 'var(--yellow-ink)'],
    green: ['var(--green-wash)', 'var(--green-ink)'],
    grey: ['var(--paper-3)', 'var(--ink-2)'],
  }[tone];
  return (
    <section className="border-t border-[var(--rule)] pt-5 first:border-t-0 first:pt-0">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]"
          style={{ background: tile[0], color: tile[1] }}
        >
          <Icon size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[0.9375rem] text-[var(--ink)]">{title}</h3>
          <p className="text-xs leading-snug text-[var(--ink-2)]">{description}</p>
        </div>
        {aside}
      </div>
      {children && <div className="mt-3">{children}</div>}
    </section>
  );
}

/** Row of mutually exclusive choices, drawn as a segmented control. */
function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  format = String,
}: {
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
  label: string;
  format?: (option: T) => string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex gap-1 rounded-[11px] bg-[var(--paper-3)] p-1"
    >
      {options.map(option => {
        const selected = option === value;
        return (
          <button
            key={String(option)}
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option)}
            className={`flex-1 rounded-[8px] border py-2 text-[0.8125rem] transition-colors ${
              selected
                ? 'border-[var(--rule)] bg-[var(--paper-2)] text-[var(--accent)]'
                : 'border-transparent text-[var(--ink-2)] hover:text-[var(--ink)]'
            }`}
          >
            {format(option)}
          </button>
        );
      })}
    </div>
  );
}

/** An on/off switch. */
function Toggle({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-150 ${
        on ? 'bg-[var(--accent-fill)]' : 'bg-[var(--rule)]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-[left] duration-150 ${
          on ? 'left-[23px]' : 'left-[3px]'
        }`}
      />
    </button>
  );
}

export default function Settings({ open, onClose, meta, onUpdate, sets, onRestored }: SettingsProps) {
  const [keyDraft, setKeyDraft] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [wipeDraft, setWipeDraft] = useState('');
  const [restoreNote, setRestoreNote] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [counted, setCounted] = useState<boolean | null>(null);
  const [wipeError, setWipeError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const hasEnvKey = Boolean(import.meta.env.VITE_GEMINI_API_KEY);

  // Reset the transient bits every time the sheet opens so a stale draft or a
  // half-typed wipe confirmation never carries over.
  useEffect(() => {
    if (!open) return;
    setKeyDraft('');
    setRevealed(false);
    setSaved(false);
    setWipeDraft('');
    setRestoreNote(null);
    setWipeError(null);
    if (!PUBLIK) return;
    readStatus()
      .then(s => setCounted(s.state === 'claimed' ? s.usage : null))
      .catch(() => setCounted(null));
  }, [open]);

  if (!meta) return null;

  const storedKey = meta.apiKey;
  const ownKey = !PUBLIK || meta.aiProvider === 'own';

  const changeCounting = async (on: boolean) => {
    setCounted(on);
    await setUsageCounting(on).catch(() => setCounted(!on));
  };

  const saveKey = async () => {
    const trimmed = keyDraft.trim();
    if (!trimmed) return;
    await onUpdate({ apiKey: trimmed });
    setKeyDraft('');
    setRevealed(false);
    setSaved(true);
  };

  const removeKey = async () => {
    await onUpdate({ apiKey: null });
    setSaved(false);
  };

  /** Illustrations live in a separate store, so a backup has to fetch them. */
  const exportAll = async () => {
    const now = new Date();
    const blobs = await getBlobsByKey(imageKeys(sets));
    const encoded: Record<string, string> = {};
    for (const [key, blob] of Object.entries(blobs)) {
      encoded[key] = await blobToBase64(blob);
    }
    downloadJson(buildExport(sets, meta, now, encoded), exportFilename(now));
  };

  const importBackup = async (file: File) => {
    setRestoreNote(null);
    try {
      const parsed = parseBackup(await file.text());
      // Counted against storage, not the rendered list, so the tally is true
      // even if the two have drifted.
      const plan = planMerge(await getAllSets(), parsed.sets);

      // Images first: a set is written only once the pictures it points at
      // are already in place, so a failure halfway cannot leave gaps.
      for (const [key, data] of Object.entries(parsed.blobs)) {
        await putBlobAt(key, base64ToBlob(data));
      }
      for (const set of parsed.sets) await putSet(set);
      if (parsed.folders.length > 0) {
        await putMeta({ folders: mergeFolders(meta.folders ?? [], parsed.folders) });
      }

      const parts = [
        plan.added > 0 ? `${plan.added} added` : null,
        plan.replaced > 0 ? `${plan.replaced} replaced` : null,
        parsed.missingImages > 0
          ? `${parsed.missingImages} image${parsed.missingImages === 1 ? '' : 's'} were not in the file`
          : null,
      ].filter(Boolean);
      await onRestored?.();
      setRestoreNote({ tone: 'ok', text: `Restored — ${parts.join(', ')}.` });
    } catch (e) {
      setRestoreNote({
        tone: 'bad',
        text: e instanceof Error ? e.message : 'That file could not be read.',
      });
    }
  };

  const wipe = async () => {
    setWipeError(null);
    try {
      // The server's half first: once this browser's data is gone, so is the way to ask again.
      if (PUBLIK) await forgetSignIn();
    } catch (e) {
      setWipeError(e instanceof Error ? e.message : 'Nothing was deleted. Try again.');
      return;
    }
    await resetDb();
    window.location.reload();
  };

  return (
    <Sheet open={open} title="Settings" subtitle="Your work is saved in this browser." onClose={onClose}>
      <div className="space-y-5">
        {/* Theme lives on the sidebar footer, next to Settings. */}
        {PUBLIK && (
          <Section
            icon={Sparkles}
            tone="blue"
            title="AI"
            description={
              ownKey
                ? 'Your own Gemini key is used, and requests go straight from this browser to Google.'
                : 'Your publik account is used, with no key to add. Requests go through publik.'
            }
          >
            <Segmented
              label="Which AI to use"
              options={['publik', 'own'] as const}
              value={ownKey ? 'own' : 'publik'}
              onChange={aiProvider => void onUpdate({ aiProvider })}
              format={o => (o === 'publik' ? 'publik' : 'My own key')}
            />
          </Section>
        )}

        {ownKey && <Section
          icon={KeyRound}
          tone="blue"
          title="Gemini API key"
          description={
            storedKey
              ? 'Stored in this browser only — it never leaves your device except to call Google.'
              : hasEnvKey
                ? 'A key from your .env is in use. Saving one here overrides it.'
                : 'Without a key you can still study saved sets and the demo, but new sets cannot be generated.'
          }
        >
          <div className="flex items-center gap-2">
            {storedKey ? (
              <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] px-3 py-2.5">
                <span
                  aria-hidden="true"
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--green-wash)] text-[var(--green-ink)]"
                >
                  <Check size={12} strokeWidth={2.5} />
                </span>
                <span className="text-[0.8125rem] text-[var(--green-ink)]">Key saved</span>
                <span className="read min-w-0 flex-1 truncate text-[0.8125rem] font-semibold text-[var(--ink-2)]">
                  {revealed ? storedKey : `••••••••  ${storedKey.slice(-4)}`}
                </span>
                <button
                  onClick={() => setRevealed(v => !v)}
                  aria-label={revealed ? 'Hide API key' : 'Show API key'}
                  className="shrink-0 text-[var(--ink-3)] transition-colors hover:text-[var(--ink)]"
                >
                  {revealed ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            ) : (
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-[10px] border border-[var(--rule)] bg-[var(--paper)] pr-2 focus-within:border-[var(--accent)]">
                <input
                  type={revealed ? 'text' : 'password'}
                  value={keyDraft}
                  onChange={e => setKeyDraft(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') void saveKey();
                  }}
                  placeholder="AIza…"
                  aria-label="Gemini API key"
                  autoComplete="off"
                  spellCheck={false}
                  className="read h-10 min-w-0 flex-1 bg-transparent px-3 text-[0.8125rem] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:outline-none"
                />
                <button
                  onClick={() => setRevealed(v => !v)}
                  aria-label={revealed ? 'Hide API key' : 'Show API key'}
                  className="shrink-0 text-[var(--ink-3)] transition-colors hover:text-[var(--ink)]"
                >
                  {revealed ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            )}

            {storedKey ? (
              <button
                onClick={() => void removeKey()}
                className="h-10 shrink-0 rounded-[10px] border border-[var(--pink-wash)] bg-[var(--paper-2)] px-4 text-[0.8125rem] text-[var(--pink-ink)] transition-colors hover:bg-[var(--pink-wash)]"
              >
                Remove
              </button>
            ) : (
              <Button size="sm" variant="primary" className="h-10" disabled={!keyDraft.trim()} onClick={() => void saveKey()}>
                Save key
              </Button>
            )}
          </div>

          <div className="mt-2.5 flex items-center gap-3">
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-[var(--accent)] hover:underline"
            >
              Get a key from Google AI Studio
              <ExternalLink size={12} />
            </a>
            {saved && !storedKey && (
              <span className="text-xs text-[var(--green-ink)]">Saved</span>
            )}
          </div>
        </Section>}

        <Section
          icon={Timer}
          tone="amber"
          title="Focus session"
          description="How long each timed study session runs."
        >
          <Segmented
            label="Default focus duration"
            options={FOCUS_OPTIONS}
            value={
              (FOCUS_OPTIONS.find(m => m === meta.focus.durationMin) ??
                FOCUS_OPTIONS[1]) as (typeof FOCUS_OPTIONS)[number]
            }
            onChange={durationMin => void onUpdate({ focus: { ...meta.focus, durationMin } })}
            format={m => `${m} min`}
          />
          <p className="mt-2.5 text-xs text-[var(--ink-2)]">
            {meta.focus.sessions > 0
              ? `${meta.focus.sessions} sessions · ${Math.round(meta.focus.totalMs / 60000)} minutes focused so far.`
              : 'No focus sessions yet.'}
          </p>
        </Section>

        <Section
          icon={Bot}
          tone="green"
          title="Coco, the study helper"
          description="Tips for the screen you’re on and shortcuts to the next step."
          aside={
            <Toggle
              label="Show Coco"
              on={meta.coco !== false}
              onChange={on => void onUpdate({ coco: on })}
            />
          }
        />

        {PUBLIK && counted !== null && (
          <Section
            icon={ChartNoAxesColumn}
            tone="grey"
            title="Count my visits"
            description="Tells publik that you opened CocoStudy and are still using it. Never what you study."
            aside={<Toggle label="Count my visits" on={counted} onChange={on => void changeCounting(on)} />}
          />
        )}

        <Section
          icon={Database}
          tone="grey"
          title="Your data"
          description="A JSON file with every set, your progress and any illustrations. Your API key is left out. Importing adds to what’s here; a set that already exists is replaced by the one in the file."
        >
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              size="sm"
              variant="ghost"
              className="h-10"
              onClick={() => void exportAll()}
              disabled={sets.length === 0}
            >
              <Download size={15} />
              Export {sets.length} {sets.length === 1 ? 'set' : 'sets'}
            </Button>

            <Button size="sm" variant="ghost" className="h-10" onClick={() => fileInput.current?.click()}>
              <Upload size={15} />
              Import backup
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              aria-label="Choose a CocoStudy backup file"
              onChange={e => {
                const file = e.target.files?.[0];
                // Cleared so picking the same file twice still fires a change.
                e.target.value = '';
                if (file) void importBackup(file);
              }}
            />
          </div>
          <a
            href="/privacy.html"
            target="_blank"
            rel="noopener"
            className="mt-3 inline-flex items-center gap-1.5 text-[0.8125rem] text-[var(--accent)] hover:underline"
          >
            What is stored and what is sent
            <ExternalLink size={13} />
          </a>

          {restoreNote && (
            <p
              className="mt-2.5 flex items-start gap-1.5 text-xs leading-relaxed"
              style={{ color: restoreNote.tone === 'ok' ? 'var(--ink)' : 'var(--red)' }}
              role="status"
            >
              {restoreNote.tone === 'ok' ? (
                <Check size={13} className="mt-0.5 shrink-0" style={{ color: 'var(--green-ink)' }} />
              ) : (
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              )}
              {restoreNote.text}
            </p>
          )}
        </Section>

        <section className="rounded-[14px] border border-[color-mix(in_srgb,var(--pink)_40%,transparent)] bg-[var(--pink-wash)] p-4">
          <div className="flex items-start gap-2.5">
            <ShieldAlert size={18} className="mt-0.5 shrink-0 text-[var(--pink-ink)]" />
            <div>
              <h3 className="text-[0.9375rem] text-[var(--pink-ink)]">Delete everything</h3>
              <p className="text-xs leading-snug text-[var(--ink-2)]">
                {PUBLIK
                  ? 'Removes all sets, cards, progress and your key, and signs this browser out of publik. This can’t be undone.'
                  : 'Removes all sets, cards, progress and your key. This can’t be undone.'}
              </p>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <input
              value={wipeDraft}
              onChange={e => setWipeDraft(e.target.value)}
              placeholder={`Type ${WIPE_PHRASE} to confirm`}
              aria-label={`Type ${WIPE_PHRASE} to confirm deleting everything`}
              autoComplete="off"
              className="h-10 min-w-0 flex-1 rounded-[10px] border border-[color-mix(in_srgb,var(--pink)_40%,transparent)] bg-[var(--paper-2)] px-3 text-[0.8125rem] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:border-[var(--pink-ink)] focus:outline-none"
            />
            <Button
              size="sm"
              variant="danger"
              className="h-10"
              disabled={wipeDraft.trim().toUpperCase() !== WIPE_PHRASE}
              onClick={() => void wipe()}
            >
              <Trash2 size={15} />
              Delete all
            </Button>
          </div>
          {wipeError && (
            <p role="alert" className="mt-2.5 text-xs text-[var(--pink-ink)]">
              {wipeError}
            </p>
          )}
        </section>
      </div>
    </Sheet>
  );
}
