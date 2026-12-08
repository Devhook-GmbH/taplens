import type { CSSProperties, ReactNode } from 'react';

/** Presentational building blocks for the admin dashboard (design tokens only). */

export const Notice = ({ children, tone = 'warn' }: { children: ReactNode; tone?: 'warn' | 'info' }) => (
  <p
    role={tone === 'warn' ? 'alert' : 'status'}
    className={
      tone === 'warn'
        ? 'rounded-2xl border border-warn-400/25 bg-warn-400/8 p-3 text-sm leading-relaxed text-ink-100'
        : 'rounded-2xl border border-white/8 bg-ink-900 p-3 text-sm leading-relaxed text-ink-300'
    }
  >
    {children}
  </p>
);

export const Button = ({
  children,
  onClick,
  type = 'button',
  variant = 'secondary',
  disabled = false,
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
}) => (
  <button
    type={type}
    onClick={onClick}
    disabled={disabled}
    className={
      variant === 'primary'
        ? 'cursor-pointer rounded-full bg-lens-400 px-5 py-2 text-sm font-semibold text-ink-950 transition duration-300 ease-lens hover:bg-lens-300 disabled:cursor-wait disabled:opacity-60'
        : 'cursor-pointer rounded-full border border-white/10 px-4 py-1.5 text-sm text-ink-100 transition duration-300 ease-lens hover:bg-white/5 disabled:cursor-wait disabled:opacity-60'
    }
  >
    {children}
  </button>
);

/** Retry-able error state: never an endless spinner. */
export const LoadError = ({
  message,
  retry,
  onRetry,
}: {
  message: string;
  retry: string;
  onRetry: () => void;
}) => (
  <div className="space-y-3">
    <Notice>{message}</Notice>
    <Button onClick={onRetry}>{retry}</Button>
  </div>
);

export const StatTile = ({
  label,
  value,
  hint,
  accent = false,
}: {
  label: string;
  value: string;
  hint?: string | undefined;
  accent?: boolean;
}) => (
  <div className="rounded-3xl border border-white/6 bg-ink-900 p-5">
    <dt className="text-xs tracking-wide text-ink-300 uppercase">{label}</dt>
    <dd
      className={`mt-2 font-display text-4xl font-semibold tabular-nums ${accent ? 'text-lens-400' : 'text-ink-50'}`}
    >
      {value}
    </dd>
    {hint && <dd className="mt-1 text-sm text-ink-400">{hint}</dd>}
  </div>
);

export interface BarItem {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly display: string;
  /** Extra context, shown on hover and read by screen readers. */
  readonly detail?: string;
}

/**
 * Ranked single-series bars (magnitude ⇒ one hue, no legend). The text is the data: label and
 * value are always printed; the bar is decorative (aria-hidden), so the list doubles as its table.
 */
export const BarList = ({
  title,
  items,
  empty,
}: {
  title: string;
  items: readonly BarItem[];
  empty: string;
}) => {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <section className="rounded-3xl border border-white/6 bg-ink-900 p-5">
      <h3 className="font-display text-base font-semibold text-ink-50">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-ink-400">{empty}</p>
      ) : (
        <ol className="mt-4 space-y-2.5">
          {items.map((item) => (
            <li key={item.key} title={item.detail} className="group">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate text-ink-200">{item.label}</span>
                <span className="shrink-0 font-mono text-ink-100 tabular-nums">{item.display}</span>
              </div>
              {item.detail && <span className="sr-only">{item.detail}</span>}
              <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-ink-800">
                <div
                  className="h-2 w-(--bar) min-w-1 rounded-full bg-lens-600 transition-colors duration-300 ease-lens group-hover:bg-lens-500"
                  // CSSOM custom property (not an HTML style attribute): allowed by the strict CSP.
                  style={{ '--bar': `${(item.value / max) * 100}%` } as CSSProperties}
                />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
};
