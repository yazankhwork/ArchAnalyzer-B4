import { useEffect, useRef, type ReactNode } from 'react';
import { useLocation } from 'react-router';

export const APP_NAME = 'ArchAnalyzer';

// The first page keeps the focus where the browser put it.
let focusedPage = 'default';

/**
 * The heading of a page. Every page has exactly one. It also sets the title of
 * the browser tab and moves the focus here after navigation, so that keyboard
 * and screen reader users start at the new page.
 */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { key } = useLocation();

  useEffect(() => {
    document.title = `${title} · ${APP_NAME}`;
  }, [title]);

  useEffect(() => {
    if (focusedPage === key) return;
    focusedPage = key;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [key]);

  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold break-words">{title}</h1>
        {subtitle && <p className="mt-1 break-words text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl bg-panel p-5" aria-label={title}>
      {title && <h2 className="text-lg font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

/** One important value. `value` is ready to display: "No value" is never replaced by 0. */
export function MetricCard({ label, value, missing = false, children }: { label: string; value: string; missing?: boolean; children?: ReactNode }) {
  return (
    <section aria-label={label} className="rounded-xl bg-panel px-5 py-4">
      <h3 className="text-sm font-normal text-muted">{label}</h3>
      <p className={`mt-1 text-3xl font-bold break-words ${missing ? 'text-muted' : 'text-heading'}`}>{value}</p>
      {children && <div className="mt-2 space-y-1 text-xs text-muted">{children}</div>}
    </section>
  );
}
