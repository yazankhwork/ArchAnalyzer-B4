import { useEffect, useRef, useState, type FormEvent } from 'react';
import { errorMessage, ApiError } from '../../services/api-error.ts';

type Errors<V> = Partial<Record<keyof V & string, string>>;

interface FormOptions<V> {
  initial: V;
  /** Returns a message for each invalid field. */
  validate(values: V): Errors<V>;
  submit(values: V): Promise<void>;
  /** Turns an error of the server into messages for fields. Messages that the server names itself are used anyway. */
  fieldErrors?(error: ApiError): Errors<V>;
}

/**
 * State of a form with text fields: values, messages for each field, one
 * message for the whole form, and protection against sending twice.
 * After a failed attempt the first invalid field gets the focus.
 */
export function useForm<V extends Record<string, string>>({ initial, validate, submit, fieldErrors }: FormOptions<V>) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Errors<V>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (Object.keys(errors).length > 0) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (running.current) return;
    const found = validate(values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;

    running.current = true;
    setBusy(true);
    try {
      await submit(values);
    } catch (error) {
      const known = error instanceof ApiError ? { ...error.fields, ...fieldErrors?.(error) } : {};
      const own = Object.fromEntries(Object.entries(known).filter(([name]) => name in values)) as Errors<V>;
      setErrors(own);
      if (Object.keys(own).length === 0) setFormError(errorMessage(error));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  /** Props for one field component. */
  const field = (name: keyof V & string) => ({
    name,
    value: values[name] as string,
    error: errors[name],
    onChange: (value: string) => setValues((current) => ({ ...current, [name]: value })),
  });

  return { formProps: { ref: formRef, onSubmit, noValidate: true }, field, formError, busy };
}
