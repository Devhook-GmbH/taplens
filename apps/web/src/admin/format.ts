/** Locale-aware formatters for the dashboard (pure, so they are trivially testable). */
export const formatters = (locale: string) => {
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const dateTime = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  });
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'medium', timeZone: 'UTC' });
  return {
    number: (n: number) => number.format(n),
    percent: (rate: number | null) => (rate === null ? '—' : percent.format(rate)),
    /** Shown in UTC (labelled) so every admin reads the same timestamp. */
    dateTime: (iso: string) => `${dateTime.format(new Date(iso))} UTC`,
    time: (iso: string) => time.format(new Date(iso)),
  };
};
export type Formatters = ReturnType<typeof formatters>;
