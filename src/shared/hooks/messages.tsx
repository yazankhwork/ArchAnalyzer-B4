import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';

export type MessageTone = 'success' | 'error';
export interface Message {
  text: string;
  tone: MessageTone;
}

interface Messages {
  message: Message | null;
  /**
   * Shows one message at the top of the page. It disappears when the user opens another page.
   * With `afterNavigation`, the next page shows it: call it together with navigate().
   */
  show(text: string, options?: { tone?: MessageTone; afterNavigation?: boolean }): void;
  dismiss(): void;
}

const MessagesContext = createContext<Messages | null>(null);

export function MessagesProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<Message | null>(null);
  const keepOnce = useRef(false);
  const { pathname } = useLocation();
  const shownPath = useRef(pathname);

  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    if (keepOnce.current) keepOnce.current = false;
    else setMessage(null);
  }, [pathname]);

  const value = useMemo<Messages>(
    () => ({
      message,
      show: (text, { tone = 'success', afterNavigation = false } = {}) => {
        keepOnce.current = afterNavigation;
        setMessage({ text, tone });
      },
      dismiss: () => setMessage(null),
    }),
    [message],
  );
  return <MessagesContext value={value}>{children}</MessagesContext>;
}

export function useMessages(): Messages {
  const messages = useContext(MessagesContext);
  if (!messages) throw new Error('useMessages needs a MessagesProvider');
  return messages;
}
