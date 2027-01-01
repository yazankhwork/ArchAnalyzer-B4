import { readFileSync } from 'node:fs';
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openApp } from './helpers.tsx';

beforeEach(() => {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(`public/data/${url.split('/').pop()}`, 'utf8')));
  return () => vi.unstubAllGlobals();
});

describe('old HW1 screens', () => {
  it('still work inside the new application', async () => {
    const { user, currentAddress } = await openApp('/old');
    await screen.findByRole('heading', { level: 1, name: 'Architecture Analysis' });
    expect(screen.getByText('Old HW1 prototype')).toBeVisible();
    await user.click(screen.getByRole('link', { name: 'Editor' }));
    await screen.findByRole('heading', { level: 1, name: /Editor/ });
    expect(currentAddress()).toBe('/old/projects/online-store/editor');
    await user.click(screen.getByRole('link', { name: 'Recommendations' }));
    await screen.findByRole('heading', { level: 1, name: 'Architecture Improvement Center' });
    await user.click(screen.getByRole('link', { name: 'Proposed Architecture' }));
    await screen.findByRole('heading', { level: 1, name: /Simulation/ });
  });

  it('their project list is replaced by the new one', async () => {
    const { currentAddress } = await openApp('/old/projects');
    await screen.findByRole('heading', { level: 1, name: 'My projects' });
    expect(currentAddress()).toBe('/projects');
  });
});
