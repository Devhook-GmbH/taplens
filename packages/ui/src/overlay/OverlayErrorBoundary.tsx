import { Component, type ErrorInfo, type ReactNode } from 'react';
import { LensIcon } from '../icons/LensIcon';

export interface OverlayErrorBoundaryProps {
  readonly children: ReactNode;
  /** Report the failure (e.g. to the diagnostic log). Must not throw. */
  readonly onError?: (error: Error, info: ErrorInfo) => void;
  readonly label?: string;
  /** Delay before the overlay is rendered again after a failure. */
  readonly retryMs?: number;
  /** Failures within `windowMs` after which the fallback stays (a fault that is not transient). */
  readonly maxFailures?: number;
  readonly windowMs?: number;
  /**
   * A failure that no re-render can fix (e.g. the extension was updated under the open page): the
   * fallback stays at once, with no retry. `onError` still hears of it, to decide what to do.
   */
  readonly isUnrecoverable?: (error: Error) => boolean;
}

interface State {
  readonly failed: boolean;
}

/**
 * Fallback UI for the injected overlay: if rendering fails, show an inert, dimmed lens icon instead
 * of a broken panel — and never let the error propagate into the host page. The overlay is tried
 * again after `retryMs` (one odd game state must not cost the rest of the session), unless it keeps
 * failing (`maxFailures` within `windowMs`) or the failure is unrecoverable (`isUnrecoverable`):
 * then the icon stays until the page is reloaded.
 */
export class OverlayErrorBoundary extends Component<OverlayErrorBoundaryProps, State> {
  override state: State = { failed: false };
  private failures: number[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    try {
      this.props.onError?.(error, info);
    } catch {
      // Reporting is best-effort.
    }
    clearTimeout(this.timer);
    if (this.unrecoverable(error)) return;
    const now = Date.now();
    const { retryMs = 3_000, maxFailures = 3, windowMs = 60_000 } = this.props;
    this.failures = [...this.failures.filter((at) => now - at < windowMs), now];
    if (this.failures.length <= maxFailures)
      this.timer = setTimeout(() => this.setState({ failed: false }), retryMs);
  }

  private unrecoverable(error: Error): boolean {
    try {
      return this.props.isUnrecoverable?.(error) ?? false;
    } catch {
      return false; // a broken classifier must not cost the retry
    }
  }

  override componentWillUnmount(): void {
    clearTimeout(this.timer);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="status"
        aria-label={this.props.label ?? 'TapLens is temporarily unavailable'}
        title={this.props.label ?? 'TapLens is temporarily unavailable'}
        className="fixed right-4 bottom-4 z-[2147483000] grid size-12 place-items-center rounded-full border border-ink-50/10 bg-ink-900/80 text-ink-400 opacity-60"
      >
        <LensIcon className="size-6" />
      </div>
    );
  }
}
