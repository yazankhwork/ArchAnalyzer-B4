import { useId, useState, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';

const INPUT =
  'w-full rounded-lg border border-control bg-app px-3 py-2.5 text-sm text-fg placeholder:text-muted aria-[invalid=true]:border-danger';

interface FieldProps {
  label: string;
  /** Hides the label on the screen. Screen readers still read it. */
  hideLabel?: boolean;
  hint?: string;
  error?: string | undefined;
  value: string;
  onChange: (value: string) => void;
}

interface ControlProps {
  id: string;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
}

/** Label, control, hint and error message, connected for screen readers. */
function Field({ label, hideLabel, hint, error, children }: Omit<FieldProps, 'value' | 'onChange'> & { children: (control: ControlProps) => ReactNode }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : '';
  const errorId = error ? `${id}-error` : '';
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'block text-sm font-medium text-fg'}>{label}</label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': `${hintId} ${errorId}`.trim() || undefined })}
      {hint && <p id={hintId} className="text-xs text-muted">{hint}</p>}
      {error && <p id={errorId} className="text-xs text-danger">{error}</p>}
    </div>
  );
}

type Native<T> = Omit<T, 'value' | 'onChange' | 'id' | 'className'>;

export function TextField({ label, hideLabel, hint, error, value, onChange, ...rest }: FieldProps & Native<InputHTMLAttributes<HTMLInputElement>>) {
  return (
    <Field {...{ label, hideLabel, hint, error }}>
      {(control) => <input type="text" {...rest} {...control} className={INPUT} value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

export function PasswordField({ label, hint, error, value, onChange, ...rest }: FieldProps & Native<InputHTMLAttributes<HTMLInputElement>>) {
  const [visible, setVisible] = useState(false);
  return (
    <Field {...{ label, hint, error }}>
      {(control) => (
        <div className="relative">
          <input {...rest} {...control} type={visible ? 'text' : 'password'} className={`${INPUT} pr-16`} value={value} onChange={(e) => onChange(e.target.value)} />
          <button
            type="button"
            aria-controls={control.id}
            aria-label={`${visible ? 'Hide' : 'Show'}: ${label}`}
            onClick={() => setVisible(!visible)}
            className="absolute inset-y-0 right-0 rounded-r-lg px-3 text-xs font-semibold text-link hover:bg-panel-raised"
          >
            {visible ? 'Hide' : 'Show'}
          </button>
        </div>
      )}
    </Field>
  );
}

export function TextAreaField({ label, hint, error, value, onChange, rows = 3, ...rest }: FieldProps & Native<TextareaHTMLAttributes<HTMLTextAreaElement>>) {
  return (
    <Field {...{ label, hint, error }}>
      {(control) => <textarea rows={rows} {...rest} {...control} className={INPUT} value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

interface SelectProps<T extends string> extends Omit<FieldProps, 'value' | 'onChange'> {
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
  disabled?: boolean;
}

export function SelectField<T extends string>({ label, hideLabel, hint, error, value, onChange, options, disabled }: SelectProps<T>) {
  return (
    <Field {...{ label, hideLabel, hint, error }}>
      {(control) => (
        <select {...control} disabled={disabled} className={INPUT} value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </Field>
  );
}
