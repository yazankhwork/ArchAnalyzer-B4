import type { ReactNode } from 'react';

const TONES = {
  info: 'border-link/40 bg-link/10 text-fg',
  example: 'border-line bg-panel text-muted',
  warn: 'border-notice/40 bg-notice/10 text-notice',
  success: 'border-score-good/40 bg-score-good/10 text-score-good',
  error: 'border-danger/50 bg-danger/10 text-danger',
};

/** A short message in the page. An error is read out at once by screen readers. */
export function Notice({ tone = 'info', title, children, actions }: { tone?: keyof typeof TONES; title?: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div role={tone === 'error' ? 'alert' : undefined} className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${TONES[tone]}`}>
      <div className="min-w-0 flex-1 basis-64 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div>{children}</div>}
      </div>
      {actions}
    </div>
  );
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center rounded-full border border-line bg-panel-raised px-2.5 py-0.5 text-xs font-semibold text-muted">{children}</span>;
}
