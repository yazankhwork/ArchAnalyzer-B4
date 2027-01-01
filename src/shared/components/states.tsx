import type { ReactNode } from 'react';
import { errorMessage } from '../../services/api-error.ts';
import { Button } from './button.tsx';

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return <p role="status" className="py-10 text-center text-muted">{label}</p>;
}

const BOX = 'rounded-xl border border-dashed border-line bg-panel/60 px-6 py-10 text-center';

/** Nothing to show, and that is not an error. */
export function EmptyState({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className={BOX}>
      <h2 className="text-xl font-semibold">{title}</h2>
      {children && <div className="mx-auto mt-2 max-w-xl text-muted">{children}</div>}
      {actions && <div className="mt-5 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}

/** Loading failed. Always offer a way to try again or to leave. */
export function ErrorState({ title, error, onRetry, actions }: { title: string; error: unknown; onRetry?: () => void; actions?: ReactNode }) {
  return (
    <div role="alert" className={BOX}>
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="mx-auto mt-2 max-w-xl text-muted">{errorMessage(error)}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {onRetry && <Button variant="primary" onClick={onRetry}>Try again</Button>}
        {actions}
      </div>
    </div>
  );
}
