import { useEffect, useState } from 'react';
import Sheet from '../ui/Sheet';
import Button from '../ui/Button';
import { NOT_REACHABLE, onRefused, showPlans, type PublikError } from '../../services/publik';

/**
 * What to do when publik turned an AI request down: no credit left, or signed
 * out since the app opened. The only place the app offers a plan.
 */
export default function CreditSheet({ onUseOwnKey }: { onUseOwnKey: () => void }) {
  const [refused, setRefused] = useState<PublikError | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(
    () =>
      onRefused(error => {
        setNote(null);
        setRefused(error);
      }),
    [],
  );

  const close = () => setRefused(null);

  const getPlan = async () => {
    setBusy(true);
    setNote(null);
    try {
      await showPlans();
      close();
    } catch (e) {
      setNote(e instanceof Error ? e.message : NOT_REACHABLE);
    } finally {
      setBusy(false);
    }
  };

  const credit = refused?.kind === 'credit';

  return (
    <Sheet open={refused !== null} title={credit ? 'You need credit for this' : 'Sign in again'} onClose={close}>
      {refused && (
        <div className="space-y-4">
          {credit && refused.why && <p className="text-sm leading-relaxed text-[var(--ink)]">{refused.why}</p>}
          {credit && refused.features && refused.features.length > 0 && (
            <div>
              <h3 className="text-[0.8125rem] text-[var(--ink-2)]">Credit powers these features:</h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-[var(--ink)]">
                {refused.features.map(feature => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-sm leading-relaxed text-[var(--ink-2)]">{refused.message}</p>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            {credit ? (
              <Button variant="primary" className="flex-1" disabled={busy} onClick={() => void getPlan()}>
                {busy ? 'Opening publik…' : 'Get a plan'}
              </Button>
            ) : (
              <Button variant="primary" className="flex-1" onClick={() => window.location.reload()}>
                Sign in with publik
              </Button>
            )}
            <Button
              className="flex-1"
              onClick={() => {
                close();
                onUseOwnKey();
              }}
            >
              Use my own key
            </Button>
          </div>
          {note && (
            <p role="alert" className="text-[0.8125rem] text-[var(--pink-ink)]">
              {note}
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}
