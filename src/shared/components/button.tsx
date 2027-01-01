import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-primary-fg hover:bg-primary-hover',
  secondary: 'border border-control bg-panel text-fg hover:bg-panel-raised',
  ghost: 'text-link hover:bg-panel-raised',
  danger: 'border border-danger/50 text-danger hover:bg-danger/10',
};
const SIZES = { md: 'px-4 py-2 text-sm', sm: 'px-2.5 py-1 text-xs' };
const BASE = 'inline-flex items-center justify-center gap-2 rounded-lg font-semibold disabled:cursor-not-allowed disabled:opacity-50';

interface Look {
  variant?: ButtonVariant;
  size?: keyof typeof SIZES;
  className?: string;
}

const look = ({ variant = 'secondary', size = 'md', className = '' }: Look) => `${BASE} ${SIZES[size]} ${VARIANTS[variant]} ${className}`.trim();

type ButtonProps = Look & ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Disables the button and shows `busyLabel` while something is running. */
  busy?: boolean;
  busyLabel?: string;
};

export function Button({ variant, size, className, busy = false, busyLabel, type = 'button', disabled, children, ...rest }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || busy} aria-busy={busy || undefined} className={look({ variant, size, className })} {...rest}>
      {busy && busyLabel ? busyLabel : children}
    </button>
  );
}

/** For navigation. It looks like a button, but it is a link. */
export function ButtonLink({ variant, size, className, ...rest }: Look & LinkProps) {
  return <Link className={look({ variant, size, className })} {...rest} />;
}

export function TextLink({ className = '', ...rest }: LinkProps & { children: ReactNode }) {
  return <Link className={`text-link underline-offset-4 hover:underline ${className}`.trim()} {...rest} />;
}
