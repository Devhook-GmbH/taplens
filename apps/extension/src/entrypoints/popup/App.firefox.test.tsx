import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { telemetryOptIn } from '../../lib/settings';

// Firefox build: opting in also needs the browser's optional data-collection permission.
vi.mock('../../lib/platform', () => ({ isFirefox: true }));
const sendMessage = vi.hoisted(() => vi.fn());
vi.mock('../../lib/messaging', () => ({ sendMessage }));
const { App } = await import('./App');

const permissions = fakeBrowser.permissions as unknown as { request: (p: unknown) => Promise<boolean> };

describe('popup telemetry opt-in on Firefox', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    sendMessage.mockReset();
    sendMessage.mockRejectedValue(new Error('no background in unit tests'));
  });

  it('requests the data-collection permission inside the click and opts in only if granted', async () => {
    const request = vi.fn(async () => true);
    permissions.request = request;
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    await user.click(screen.getByRole('switch'));
    await waitFor(() => expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true'));
    expect(request).toHaveBeenCalledWith({ data_collection: ['technicalAndInteraction'] });
    expect(await telemetryOptIn.getValue()).toBe(true);
  });

  it('stays off when Firefox refuses the permission', async () => {
    permissions.request = vi.fn(async () => false);
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(screen.getByRole('switch')).toBeEnabled());
    await user.click(screen.getByRole('switch'));
    await waitFor(() => expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false'));
    expect(await telemetryOptIn.getValue()).toBe(false);
  });

  it('turning it off never asks Firefox for anything', async () => {
    await telemetryOptIn.setValue(true);
    const request = vi.fn(async () => true);
    permissions.request = request;
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true'));
    await user.click(screen.getByRole('switch'));
    await waitFor(() => expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false'));
    expect(request).not.toHaveBeenCalled();
    expect(await telemetryOptIn.getValue()).toBe(false);
  });
});
