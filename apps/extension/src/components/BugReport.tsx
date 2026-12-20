import type { BugReportSubmission, DiagnosticSnapshot } from '@taplens/shared';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import type { BugReportResult } from '../lib/bug-report/bug-report-client';
import type { ExtensionMessages } from '../locales';

type Strings = ExtensionMessages['popup'];

/** What the report needs from the background and the browser (composed by each page). */
export interface BugReportApi {
  /** The allow-listed diagnostic snapshot the user sees before sending. */
  snapshot(): Promise<DiagnosticSnapshot>;
  send(report: BugReportSubmission): Promise<BugReportResult>;
  /** Opens the support page in the UI language (the e-mail fallback). */
  openSupport(): Promise<unknown>;
}

const Notice = ({ children }: { children: string }) => (
  <p
    role="alert"
    className="rounded-2xl border border-warn-400/25 bg-warn-400/8 p-3 text-sm leading-relaxed text-ink-100"
  >
    {children}
  </p>
);

/**
 * "Report a bug", the same flow on every page: `open()` builds the snapshot, then a native modal dialog
 * shows it, takes an optional description and sends it (or copies it for the support page). Focus moves
 * inside, Esc closes it and the browser returns focus to the control that opened it.
 */
export const useBugReport = (strings: Strings, api: BugReportApi) => {
  const [snapshot, setSnapshot] = useState<DiagnosticSnapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [description, setDescription] = useState('');
  const [delivery, setDelivery] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [reportId, setReportId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const descriptionId = useId();
  const descriptionHintId = useId();
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!snapshot || !dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, [snapshot]);

  const reset = () => {
    setSnapshot(null);
    setDescription('');
    setDelivery('idle');
    setReportId(null);
    setCopy('idle');
  };

  const open = async () => {
    setFailed(false);
    try {
      setSnapshot(await api.snapshot());
    } catch {
      setFailed(true);
    }
  };

  const send = async () => {
    if (!snapshot) return;
    setDelivery('sending');
    try {
      const trimmed = description.trim();
      const result = await api.send({ snapshot, ...(trimmed ? { description: trimmed } : {}) });
      setReportId(result.status === 'sent' ? (result.reportId ?? null) : null);
      setDelivery(result.status === 'sent' ? 'sent' : 'failed');
    } catch {
      setDelivery('failed'); // background unreachable: same recovery path as a network error
    }
  };

  const copyAndOpen = async () => {
    if (!snapshot) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
    await api.openSupport();
  };

  const close = () => {
    const dialog = dialogRef.current;
    if (dialog?.open && typeof dialog.close === 'function') dialog.close();
    else reset();
  };

  const dialog: ReactNode = snapshot && (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={reset}
      className="m-auto w-[calc(100%-1.5rem)] max-w-sm rounded-2xl border border-ink-50/10 bg-ink-950 p-0 text-ink-100 shadow-float backdrop:bg-ink-950/70"
    >
      <section className="space-y-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id={titleId} className="font-display text-base font-semibold">
            {strings.reportTitle}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label={strings.close}
            className="grid size-11 cursor-pointer place-items-center rounded-full text-ink-300 hover:bg-ink-50/5 hover:text-ink-50"
          >
            <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
              <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <h3 className="text-xs font-medium text-ink-300">{strings.snapshotTitle}</h3>
        <pre
          // biome-ignore lint/a11y/noNoninteractiveTabindex: WCAG 2.1.1: scrollable region must be keyboard-scrollable (axe scrollable-region-focusable).
          tabIndex={0}
          className="max-h-32 overflow-auto rounded-xl bg-ink-900 p-3 font-mono text-[0.6875rem] text-ink-200"
        >
          {JSON.stringify(snapshot, null, 2)}
        </pre>
        {delivery === 'sent' ? (
          <div role="status" className="rounded-2xl bg-lens-400/10 p-3 text-sm text-lens-300">
            <p>{strings.sent}</p>
            {/* The server's reference (ADR-0044): selectable, to quote in an e-mail to support. */}
            {reportId && (
              <p className="mt-1 text-xs text-ink-200">
                {strings.reportReference} <code className="font-mono break-all">{reportId}</code>
              </p>
            )}
          </div>
        ) : (
          <>
            <label htmlFor={descriptionId} className="block text-xs font-medium text-ink-300">
              {strings.description}
            </label>
            <textarea
              id={descriptionId}
              aria-describedby={descriptionHintId}
              value={description}
              maxLength={1000}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
              className="w-full resize-none rounded-xl border border-ink-50/10 bg-ink-900 p-2 text-sm text-ink-100"
            />
            <p id={descriptionHintId} className="text-[0.6875rem] text-ink-300">
              {strings.descriptionHint}
            </p>
            {delivery === 'failed' && <Notice>{strings.sendError}</Notice>}
            <button
              type="button"
              onClick={() => void send()}
              disabled={delivery === 'sending'}
              className="min-h-11 w-full cursor-pointer rounded-full bg-lens-400 text-sm font-semibold text-ink-950 transition hover:bg-lens-300 disabled:cursor-wait disabled:opacity-60"
            >
              {delivery === 'sending' ? strings.sending : strings.send}
            </button>
          </>
        )}
        {copy === 'failed' && <Notice>{strings.copyError}</Notice>}
        <button
          type="button"
          onClick={() => void copyAndOpen()}
          className="min-h-11 w-full cursor-pointer text-xs text-ink-300 underline-offset-2 hover:text-ink-100 hover:underline"
        >
          {copy === 'copied' ? strings.copied : strings.copyAndOpen}
        </button>
      </section>
    </dialog>
  );

  /** Shown where the page puts it when the snapshot could not be built. */
  const failure: ReactNode = failed && <Notice>{strings.snapshotError}</Notice>;

  return { open: () => void open(), failure, dialog };
};
