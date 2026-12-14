import { useEffect, useId, useState } from 'react';
import { browser } from 'wxt/browser';
import { isFirefox } from '../lib/platform';
import { telemetryOptIn } from '../lib/settings';
import { type PermissionsApi, requestTechnicalDataConsent } from '../lib/telemetry/firefox-consent';

/**
 * The anonymous-telemetry opt-in (ADR-0014), shared by the popup and the dashboard Settings. Off until
 * the player turns it on; follows changes made in the other surface (chrome.storage.onChanged).
 */
export const TelemetrySwitch = ({
  label,
  hint,
  className = '',
}: {
  label: string;
  hint: string;
  className?: string;
}) => {
  // null until the stored preference is read: the switch stays disabled so a late read can never
  // overwrite the user's click.
  const [optIn, setOptIn] = useState<boolean | null>(null);
  const id = useId();

  useEffect(() => {
    // Unreadable preference ⇒ show the privacy-safe state (off) rather than guessing "on".
    telemetryOptIn
      .getValue()
      .then((value) => setOptIn(value === true))
      .catch(() => setOptIn(false));
    try {
      return telemetryOptIn.watch((value) => setOptIn(value === true));
    } catch {
      return undefined;
    }
  }, []);

  const toggle = async () => {
    if (optIn === null) return;
    const next = !optIn;
    // Firefox: turning it on also needs the browser's data-collection permission, requested inside
    // this click (before any await). Refused ⇒ stays off.
    const firefoxConsent =
      next && isFirefox
        ? requestTechnicalDataConsent(browser.permissions as unknown as PermissionsApi)
        : Promise.resolve(true);
    setOptIn(next);
    try {
      if (!(await firefoxConsent)) throw new Error('data-collection permission refused');
      await telemetryOptIn.setValue(next);
    } catch {
      setOptIn(!next); // keep UI truthful if consent was refused or the write failed
    }
  };

  return (
    <div className={`flex items-start gap-3 ${className}`}>
      <div className="flex-1">
        <label htmlFor={id} className="block text-sm font-medium text-ink-100">
          {label}
        </label>
        <p className="mt-0.5 text-xs text-ink-300">{hint}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={optIn === true}
        disabled={optIn === null}
        onClick={() => void toggle()}
        className={`relative mt-0.5 h-6 w-10 shrink-0 cursor-pointer rounded-full disabled:cursor-wait transition duration-300 ease-lens focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lens-400 ${optIn ? 'bg-lens-600' : 'bg-ink-600'}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-ink-50 shadow transition-transform duration-300 ease-lens ${optIn ? 'translate-x-4' : ''}`}
        />
      </button>
    </div>
  );
};
