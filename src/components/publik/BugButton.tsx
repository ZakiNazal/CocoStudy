import { useEffect, useRef } from 'react';
import { version } from '../../../package.json';
import { ORIGIN } from '../../services/publik';

type Page = 'sign-in' | 'start' | 'notes' | 'cards' | 'quiz' | 'tutor';

/** The pages opened so far, for the report. Fixed names only, never a study set's title. */
const visited: Page[] = [];

const COLORS = {
  bg: 'var(--paper-2)',
  surface: 'var(--paper-3)',
  text: 'var(--ink)',
  muted: 'var(--ink-2)',
  line: 'var(--rule)',
  warn: 'var(--pink-ink)',
  // The display face has one weight, so the form's bold labels would be smeared in it.
  font: 'var(--font-read)',
};

interface BugButtonProps {
  page: Page;
  /** At the top right of the window, for a page that has no bar. */
  floating?: boolean;
}

/**
 * publik's "Report a Bug" button. publik asks every app it lists to have one,
 * before the sign-in too.
 *
 * Its module is loaded from here and nowhere else, so the build for
 * cocostudy.space, which never renders this, does not contain it.
 */
export default function BugButton({ page, floating = false }: BugButtonProps) {
  const slot = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (visited[visited.length - 1] !== page) visited.push(page);
    if (visited.length > 8) visited.shift();
  }, [page]);

  useEffect(() => {
    let gone = false;
    let remove: (() => void) | undefined;
    void import('./publik-report.js')
      .then(() => {
        if (gone) return;
        remove = PublikReport.mount({
          app: 'CocoStudy',
          version,
          platform: 'web',
          target: floating ? undefined : slot.current,
          colors: COLORS,
          pages: () => visited,
          // Straight from the browser: through our server, everyone would share publik's limit of 10 an hour.
          send: report => PublikReport.post(report, { url: `${ORIGIN}/api/report` }),
        });
      })
      .catch(() => {
        // Offline before it was ever loaded: the app works without the button.
      });
    return () => {
      gone = true;
      remove?.();
    };
  }, [floating]);

  return floating ? null : <span ref={slot} className="ml-auto flex shrink-0" />;
}
