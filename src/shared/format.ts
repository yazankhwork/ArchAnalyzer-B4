import type { Direction, Outcome } from '@archanalyzer/contracts';

const DATE = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? 'Unknown date' : DATE.format(date);
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
export { plural };

/** Rounded only for display. A small value is never shown as 0, because 0 would be another result. */
export function formatNumber(value: number, decimals: number): string {
  const digits = Math.min(Math.max(Math.trunc(decimals), 0), 20);
  const smallest = 10 ** -digits;
  const format = (n: number) => new Intl.NumberFormat('en', { maximumFractionDigits: digits }).format(n);
  if (value !== 0 && Number(value.toFixed(digits)) === 0) return value > 0 ? `< ${format(smallest)}` : `> -${format(smallest)}`;
  return format(value);
}

export const NO_VALUE = 'No value';

/** A missing value is always "No value" and never 0. */
export function formatOutcome(outcome: Outcome, { decimals, unit }: { decimals: number; unit: string }): string {
  if (!outcome.ok) return NO_VALUE;
  if (typeof outcome.value === 'boolean') return outcome.value ? 'Yes' : 'No';
  const number = formatNumber(outcome.value, decimals);
  return unit ? `${number} ${unit}` : number;
}

export const DIRECTION_TEXT: Record<Direction, string> = {
  higher: 'A higher value is better',
  lower: 'A lower value is better',
  target: 'Should be close to a target',
  informational: 'For information only',
  'not-validated': 'Not validated, so no judgement',
};
