import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Button from '../ui/Button';
import BugButton from './BugButton';
import {
  NOT_REACHABLE,
  PublikError,
  beginSignIn,
  readStatus,
  showPublikPage,
  type GateState,
} from '../../services/publik';
import { getMeta } from '../../lib/db';
import { applyTheme } from '../../lib/theme';

/** How often an open, visible app says it is still in use. */
const STILL_HERE_MS = 10 * 60_000;

type View = { state: 'checking' } | GateState;

/**
 * Sign in with publik, before the app's first screen.
 *
 * publik asks every app it lists to open this way, and there is no other way
 * past it. The app below is not mounted until the server says this browser is
 * signed in.
 */
export default function PublikGate({ children }: { children: ReactNode }) {
  const [view, setView] = useState<View>({ state: 'checking' });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const check = useCallback(async () => {
    setView({ state: 'checking' });
    try {
      setView(await readStatus());
    } catch (e) {
      setView({ state: 'unreachable', message: e instanceof PublikError && e.kind !== 'network' ? e.message : NOT_REACHABLE });
    }
  }, []);

  useEffect(() => {
    // The app normally sets the theme, and it is not running yet.
    void getMeta().then(meta => applyTheme(meta.theme, document.documentElement));
    void check();
  }, [check]);

  const open = view.state === 'claimed';

  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void readStatus().catch(() => {});
    }, STILL_HERE_MS);
    return () => clearInterval(timer);
  }, [open]);

  useEffect(() => {
    if (view.state === 'unreachable') heading.current?.focus();
  }, [view.state]);

  const signIn = async () => {
    setBusy(true);
    setNote(null);
    try {
      let next = await beginSignIn();
      if (next.state === 'sign_in') {
        if (!next.embedUrl) throw new PublikError('unavailable', NOT_REACHABLE);
        await showPublikPage(next.embedUrl);
        next = await readStatus();
        if (next.state === 'sign_in') setNote('You are not signed in yet. Press Sign in with publik to try again.');
      }
      setView(next);
    } catch (e) {
      setNote(e instanceof Error ? e.message : NOT_REACHABLE);
    } finally {
      setBusy(false);
    }
  };

  if (open) return <>{children}</>;

  return (
    // Room above the card for the bug button, and `m-auto` so a short window can still scroll to the card's top.
    <main className="flex h-full w-full overflow-y-auto bg-[var(--paper)] px-5 py-16">
      <BugButton page="sign-in" floating />
      <div className="m-auto w-full max-w-[26rem] rounded-[22px] border border-[var(--rule)] bg-[var(--paper-2)] px-6 py-8 sm:px-8">
        <div className="flex items-center gap-2.5">
          <img src="/mark.png" alt="" className="h-9 w-9 shrink-0" />
          <span className="display text-[1.375rem] leading-none text-[var(--ink)]">CocoStudy</span>
        </div>

        {view.state === 'checking' ? (
          <p role="status" className="mt-6 text-sm text-[var(--ink-2)]">
            Checking your sign-in…
          </p>
        ) : view.state === 'unreachable' ? (
          <>
            <h1 ref={heading} tabIndex={-1} className="display mt-6 text-[1.5rem] leading-tight text-[var(--ink)] outline-none">
              Can’t sign you in right now
            </h1>
            <p role="alert" className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">
              {view.message}
            </p>
            <Button variant="primary" className="mt-6 w-full" onClick={() => void check()}>
              Retry
            </Button>
          </>
        ) : (
          <>
            <h1 className="display mt-6 text-[1.5rem] leading-tight text-[var(--ink)]">
              Turn your course material into something you can study
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ink-2)]">
              Sign in to use the AI with no key of your own. Your study sets are saved in this browser.
            </p>
            <Button variant="primary" className="mt-6 w-full" disabled={busy} onClick={() => void signIn()}>
              {busy ? 'Opening publik…' : 'Sign in with publik'}
            </Button>
            {note && (
              <p role="alert" className="mt-3 text-[0.8125rem] leading-relaxed text-[var(--pink-ink)]">
                {note}
              </p>
            )}
          </>
        )}

        <a
          href="/privacy.html#publik"
          className="mt-6 inline-block text-[0.8125rem] text-[var(--accent)] hover:underline"
        >
          What is stored and what is sent
        </a>
      </div>
    </main>
  );
}
