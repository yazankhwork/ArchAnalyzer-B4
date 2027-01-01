import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/services/api-error.ts';
import { THEME_KEY } from '../../src/shared/hooks/theme.tsx';
import { openApp, USER } from './helpers.tsx';

const heading = (name: string) => screen.findByRole('heading', { level: 1, name });

describe('access rules', () => {
  it('sends a guest to the login page and afterwards to the page that was asked for', async () => {
    const { user, currentAddress } = await openApp('/projects/example-complete/history', { signedIn: false });
    await heading('Welcome back');
    await user.type(screen.getByLabelText('Email address'), USER.email);
    await user.type(screen.getByLabelText('Password'), USER.password);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await heading('History');
    expect(currentAddress()).toBe('/projects/example-complete/history');
  });

  it('sends a signed-in user from the login page to the projects', async () => {
    const { currentAddress } = await openApp('/login');
    await heading('My projects');
    expect(currentAddress()).toBe('/projects');
  });

  it('returns to the login page with an explanation when the server ends the session', async () => {
    const { expireSession } = await openApp('/projects');
    await heading('My projects');
    act(expireSession);
    await heading('Welcome back');
    expect(screen.getByText(/Your session has ended/)).toBeVisible();
  });

  it('after signing out, the next user does not get the old page', async () => {
    const { user, currentAddress } = await openApp('/projects/example-complete/history');
    await heading('History');
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await heading('Welcome back');
    expect(screen.getByText('You are signed out.')).toBeVisible();
    await user.type(screen.getByLabelText('Email address'), 'other@example.com');
    await user.type(screen.getByLabelText('Password'), 'x{Enter}');
    await heading('My projects');
    expect(currentAddress()).toBe('/projects');
  });

  it('stays signed in and says so when signing out fails', async () => {
    const { user } = await openApp('/projects', { auth: { signOut: async () => { throw new ApiError('network', 'The server cannot be reached.'); } } });
    await heading('My projects');
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(/You are still signed in/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled();
  });

  it('shows an error with a retry when the server cannot be reached at the start', async () => {
    let calls = 0;
    const { user } = await openApp('/projects', {
      auth: { currentUser: async () => {
        calls += 1;
        if (calls === 1) throw new ApiError('network', 'The server cannot be reached.');
        return { id: 'u', name: 'Dana', email: USER.email };
      } },
    });
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await heading('My projects');
  });
});

describe('navigation', () => {
  it('opens the newest analysis for a project address and marks the tab', async () => {
    const { currentAddress } = await openApp('/projects/example-complete');
    await heading('Analysis');
    expect(currentAddress()).toBe('/projects/example-complete/analysis');
    const tabs = screen.getByRole('navigation', { name: 'Project' });
    expect(within(tabs).getByRole('link', { name: 'Analysis' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getByRole('link', { name: 'Graph' })).not.toHaveAttribute('aria-current');
  });

  it('moves the focus to the heading and sets the title after navigation', async () => {
    const { user } = await openApp('/projects/example-complete/analysis');
    await heading('Analysis');
    await user.click(screen.getByRole('link', { name: 'History' }));
    await waitFor(async () => expect(await heading('History')).toHaveFocus());
    expect(document.title).toBe('History · ArchAnalyzer');
  });

  it('says honestly that the screens of the other packages are not ready', async () => {
    await openApp('/projects/example-complete/graph');
    await heading('Graph');
    expect(screen.getByText('This screen is not ready yet')).toBeVisible();
  });

  it('shows a message for an unknown page and for an unknown project', async () => {
    await openApp('/nothing');
    await heading('Page not found');
  });

  it('shows a message for an unknown project, without tabs', async () => {
    await openApp('/projects/unknown/analysis');
    expect(await screen.findByText('Project not found')).toBeVisible();
    expect(screen.queryByRole('navigation', { name: 'Project' })).not.toBeInTheDocument();
  });

  it('the skip link moves the focus and keeps the address', async () => {
    const { user, currentAddress } = await openApp('/projects');
    await heading('My projects');
    await user.click(screen.getByRole('link', { name: 'Skip to main content' }));
    expect(screen.getByRole('main')).toHaveFocus();
    expect(currentAddress()).toBe('/projects');
  });
});

describe('colour mode', () => {
  it('switches, saves the choice in the format that index.html reads, and keeps typed text', async () => {
    const { user } = await openApp('/login', { signedIn: false });
    await user.type(await screen.findByLabelText('Email address'), 'dana');
    await user.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('"dark"');
    expect(screen.getByLabelText('Email address')).toHaveValue('dana');
    await user.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    expect(localStorage.getItem(THEME_KEY)).toBe('"light"');
  });

  it('starts with the choice that index.html has already applied', async () => {
    document.documentElement.dataset.theme = 'dark';
    await openApp('/login', { signedIn: false });
    expect(await screen.findByRole('button', { name: 'Switch to light mode' })).toBeVisible();
  });
});
