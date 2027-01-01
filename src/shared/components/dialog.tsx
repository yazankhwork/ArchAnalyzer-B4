import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { errorMessage } from '../../services/api-error.ts';
import { Button } from './button.tsx';
import { Notice } from './notice.tsx';

/**
 * A modal dialog. Render it only while it is open:
 *   {open && <Dialog title="..." onClose={() => setOpen(false)}>...</Dialog>}
 * The native <dialog> keeps the focus inside. Escape closes it, and the focus
 * returns to the element that opened it.
 */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl border border-line bg-panel p-0 text-fg shadow-2xl"
    >
      <div className="space-y-4 p-6">
        <h2 id={titleId} className="text-xl font-semibold">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export function DialogActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap justify-end gap-2 pt-2">{children}</div>;
}

interface ConfirmProps {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busyLabel: string;
  /** If it fails, the dialog stays open and shows the error. */
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

/** Asks before something that cannot be undone. */
export function ConfirmDialog({ title, children, confirmLabel, busyLabel, onConfirm, onClose }: ConfirmProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (cause) {
      setError(errorMessage(cause));
      setBusy(false);
    }
  }

  return (
    <Dialog title={title} onClose={onClose}>
      <div className="space-y-2 text-muted">{children}</div>
      {error && <Notice tone="error">{error}</Notice>}
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="danger" busy={busy} busyLabel={busyLabel} onClick={() => void confirm()}>{confirmLabel}</Button>
      </DialogActions>
    </Dialog>
  );
}
