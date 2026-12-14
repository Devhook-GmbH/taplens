import { Component, type ErrorInfo, type ReactNode } from 'react';
import { LensIcon } from '../icons/LensIcon';

export interface OverlayErrorBoundaryProps {
  readonly children: ReactNode;
  /** Report the failure (e.g. to the diagnostic log). Must not throw. */
  readonly onError?: (error: Error, info: ErrorInfo) => void;
  readonly label?: string;
}

interface State {
  readonly failed: boolean;
}

/**
 * Fallback UI for the injected overlay: if rendering fails, show an inert, dimmed lens icon instead
 * of a broken panel — and never let the error propagate into the host page.
 */
export class OverlayErrorBoundary extends Component<OverlayErrorBoundaryProps, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    try {
      this.props.onError?.(error, info);
    } catch {
      // Reporting is best-effort.
    }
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
