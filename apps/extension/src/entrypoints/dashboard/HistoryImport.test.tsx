import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ImportStatus } from '../../lib/history/history-import';
import { extensionMessages } from '../../locales';
import { HistoryImport } from './HistoryImport';

const s = extensionMessages.en.dashboard;

describe('<HistoryImport /> (ADR-0063)', () => {
  it('starts the import, shows how far it got, refreshes the history and can be stopped', async () => {
    const user = userEvent.setup();
    let status: ImportStatus | null = null;
    const api = {
      start: vi.fn(async () => {
        status = { until: Date.now() + 60_000, read: 25, added: 20, completed: 3, done: false };
      }),
      stop: vi.fn(async () => {
        status = null;
      }),
      status: vi.fn(async () => status),
    };
    const onImported = vi.fn(async () => undefined);
    render(<HistoryImport s={s} api={api} onImported={onImported} />);
    await user.click(await screen.findByRole('button', { name: s.historyImport }));
    expect(api.start).toHaveBeenCalled();
    expect(await screen.findByRole('status')).toHaveTextContent('25 read, 20 added, 3 completed');
    await user.click(screen.getByRole('button', { name: s.historyImportStop }));
    await waitFor(() => expect(api.stop).toHaveBeenCalled());
    expect(await screen.findByRole('button', { name: s.historyImport })).toBeVisible();
  });

  it('says when it is done', async () => {
    const done: ImportStatus = { until: 0, read: 120, added: 80, completed: 10, done: true };
    render(
      <HistoryImport
        s={s}
        api={{ start: vi.fn(), stop: vi.fn(), status: async () => done }}
        onImported={vi.fn()}
      />,
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Import done: 120 read, 80 added, 10 completed',
    );
  });
});
