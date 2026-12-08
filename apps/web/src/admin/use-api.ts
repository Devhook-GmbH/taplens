import { useCallback, useEffect, useState } from 'react';
import type { ApiFailure, ApiResult } from './admin-api';

export type Loadable<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error' };

/** Auth failures are handled by the app shell (sign-in again / not authorised), not by each panel. */
export type AuthFailureHandler = (reason: 'unauthenticated' | 'forbidden') => void;

export const isAuthFailure = (reason: ApiFailure): reason is 'unauthenticated' | 'forbidden' =>
  reason === 'unauthenticated' || reason === 'forbidden';

/**
 * Loads `request` whenever its identity changes; exposes explicit loading/error states and a retry.
 * Late responses from a superseded request are ignored (no state flashes when filters change fast).
 */
export const useApi = <T>(request: () => Promise<ApiResult<T>>, onAuthFailure: AuthFailureHandler) => {
  const [state, setState] = useState<Loadable<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the retry trigger.
  useEffect(() => {
    let current = true;
    setState({ status: 'loading' });
    request().then((result) => {
      if (!current) return;
      if (result.ok) setState({ status: 'ready', data: result.data });
      else if (isAuthFailure(result.reason)) onAuthFailure(result.reason);
      else setState({ status: 'error' });
    });
    return () => {
      current = false;
    };
  }, [request, onAuthFailure, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, setState, retry };
};
