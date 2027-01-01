export type ApiErrorKind = 'network' | 'timeout' | 'http' | 'invalid-response';

/** Every failed request becomes an ApiError. `message` can be shown to the user. */
export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  /** HTTP status, or 0 if there was no answer. */
  readonly status: number;
  /** Messages of the server for single form fields. */
  readonly fields: Record<string, string>;

  constructor(kind: ApiErrorKind, message: string, { status = 0, fields = {} }: { status?: number; fields?: Record<string, string> } = {}) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.fields = fields;
  }
}

export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404;

/** A text for the user. Details of programming mistakes are not shown. */
export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}
