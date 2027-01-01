import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { ErrorState, LoadingState } from '../shared/components/index.ts';
import { useSession } from '../shared/hooks/session.tsx';
import { paths } from '../shared/paths.ts';

interface LoginState {
  from?: string;
}

/** Waits until the server has said who is signed in, so that no screen flashes. */
function SessionGate({ children }: { children: ReactNode }) {
  const { state, retry } = useSession();
  if (state.status === 'loading') return <LoadingState label="Starting…" />;
  if (state.status === 'error') return <main className="mx-auto max-w-2xl px-4 py-16"><ErrorState title="ArchAnalyzer cannot start" error={state.error} onRetry={retry} /></main>;
  return children;
}

/** Pages for signed-in users. Others go to the login page and come back afterwards. */
export function RequireUser() {
  const { state } = useSession();
  const { pathname, search } = useLocation();
  // After signing out on purpose, another person may sign in: do not open the old page for them.
  const from = state.status === 'guest' && state.reason === 'signed-out' ? undefined : `${pathname}${search}`;
  return <SessionGate>{state.status === 'signed-in' ? <Outlet /> : <Navigate to={paths.login} replace state={{ from } satisfies LoginState} />}</SessionGate>;
}

/** Login and registration. A signed-in user goes on to the page that was asked for. */
export function RequireGuest() {
  const { state } = useSession();
  const { from } = (useLocation().state ?? {}) as LoginState;
  return <SessionGate>{state.status === 'signed-in' ? <Navigate to={from ?? paths.projects} replace /> : <Outlet />}</SessionGate>;
}
