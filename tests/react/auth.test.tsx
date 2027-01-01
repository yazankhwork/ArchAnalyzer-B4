import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/services/api-error.ts';
import { validateRegistration } from '../../src/features/auth/validation.ts';
import { openApp } from './helpers.tsx';

describe('login', () => {
  it('explains empty fields, focuses the first one and sends nothing', async () => {
    const signIn = vi.fn();
    const { user } = await openApp('/login', { signedIn: false, auth: { signIn } });
    await user.click(await screen.findByRole('button', { name: 'Sign in' }));
    const email = screen.getByLabelText('Email address');
    expect(email).toHaveFocus();
    expect(email).toBeInvalid();
    expect(email).toHaveAccessibleDescription('Enter your email address.');
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password.');
    expect(signIn).not.toHaveBeenCalled();
  });

  it('shows the refusal of the server and keeps the email address', async () => {
    const { user } = await openApp('/login', { signedIn: false, auth: { signIn: async () => { throw new ApiError('http', 'Invalid email or password', { status: 401 }); } } });
    await user.type(await screen.findByLabelText('Email address'), 'dana@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(screen.getByLabelText('Email address')).toHaveValue('dana@example.com');
  });

  it('sends only once while the server is working', async () => {
    const signIn = vi.fn(() => new Promise<never>(() => {}));
    const { user } = await openApp('/login', { signedIn: false, auth: { signIn } });
    await user.type(await screen.findByLabelText('Email address'), 'dana@example.com');
    await user.type(screen.getByLabelText('Password'), 'secret{Enter}{Enter}');
    expect(await screen.findByRole('button', { name: 'Signing in…' })).toBeDisabled();
    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it('can be used with the keyboard alone', async () => {
    const { user } = await openApp('/login', { signedIn: false });
    await screen.findByLabelText('Email address');
    for (const name of ['Email address', 'Password']) {
      await user.tab();
      expect(screen.getByLabelText(name)).toHaveFocus();
    }
    await user.tab();
    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
    await user.tab();
    expect(screen.getByRole('button', { name: 'Sign in' })).toHaveFocus();
  });
});

describe('registration', () => {
  it('creates the account and opens the projects', async () => {
    const { user } = await openApp('/register', { signedIn: false });
    await user.type(await screen.findByLabelText('Name'), ' Dana Levi ');
    await user.type(screen.getByLabelText('Email address'), 'dana@example.com');
    await user.type(screen.getByLabelText('Password'), 'long-enough');
    await user.type(screen.getByLabelText('Repeat password'), 'long-enough{Enter}');
    await screen.findByRole('heading', { level: 1, name: 'My projects' });
    expect(screen.getByText('Dana Levi')).toBeVisible();
  });

  it('shows a used email address at the field', async () => {
    const { user } = await openApp('/register', { signedIn: false, auth: { register: async () => { throw new ApiError('http', 'Email is already registered', { status: 409 }); } } });
    await user.type(await screen.findByLabelText('Name'), 'Dana');
    await user.type(screen.getByLabelText('Email address'), 'dana@example.com');
    await user.type(screen.getByLabelText('Password'), 'long-enough');
    await user.type(screen.getByLabelText('Repeat password'), 'long-enough{Enter}');
    await waitFor(() => expect(screen.getByLabelText('Email address')).toHaveAccessibleDescription(/already an account/));
    expect(screen.getByLabelText('Email address')).toHaveFocus();
  });

  it('checks the limits of the server', () => {
    const valid = { name: 'Dana', email: 'dana@example.com', password: 'long-enough', confirm: 'long-enough' };
    const errorsOf = (change: Partial<typeof valid>) => Object.keys(validateRegistration({ ...valid, ...change }));
    expect(errorsOf({})).toEqual([]);
    expect(errorsOf({ name: ' D ' })).toEqual(['name']);
    expect(errorsOf({ email: 'dana@example' })).toEqual(['email']);
    expect(errorsOf({ password: 'short', confirm: 'short' })).toEqual(['password']);
    expect(errorsOf({ confirm: 'other' })).toEqual(['confirm']);
    const hebrew = 'א'.repeat(37); // 74 bytes
    expect(errorsOf({ password: hebrew, confirm: hebrew })).toEqual(['password']);
  });
});
