import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { User } from '../../services/types.ts';
import { useServices } from './services.tsx';

type SessionState =
  | { status: 'loading'; user: null }
  | { status: 'error'; user: null; error: unknown }
  /** `signed-out`: by the user. `expired`: the server ended the session. `none`: there was no session. */
  | { status: 'guest'; user: null; reason: 'none' | 'signed-out' | 'expired' }
  | { status: 'signed-in'; user: User };

interface Session {
  state: SessionState;
  signIn(input: { email: string; password: string }): Promise<User>;
  register(input: { name: string; email: string; password: string }): Promise<User>;
  signOut(): Promise<void>;
  /** Asks the server again, after an error. */
  retry(): void;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const services = useServices();
  const [state, setState] = useState<SessionState>({ status: 'loading', user: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    services.auth.currentUser(controller.signal).then(
      (user) => {
        if (!controller.signal.aborted) setState(user ? { status: 'signed-in', user } : { status: 'guest', user: null, reason: 'none' });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ status: 'error', user: null, error });
      },
    );
    return () => controller.abort();
  }, [services, attempt]);

  useEffect(
    () => services.onSessionExpired(() => setState((current) => (current.status === 'signed-in' ? { status: 'guest', user: null, reason: 'expired' } : current))),
    [services],
  );

  const enter = useCallback((user: User) => {
    setState({ status: 'signed-in', user });
    return user;
  }, []);

  const session = useMemo<Session>(
    () => ({
      state,
      signIn: async (input) => enter(await services.auth.signIn(input)),
      register: async (input) => enter(await services.auth.register(input)),
      signOut: async () => {
        await services.auth.signOut();
        setState({ status: 'guest', user: null, reason: 'signed-out' });
      },
      retry: () => {
        setState({ status: 'loading', user: null });
        setAttempt((n) => n + 1);
      },
    }),
    [state, services, enter],
  );
  return <SessionContext value={session}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession needs a SessionProvider');
  return session;
}
