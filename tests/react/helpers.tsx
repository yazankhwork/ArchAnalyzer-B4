import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { App } from '../../src/app/app.tsx';
import { createStandInAnalyses, createStandInAuth, createStandInProjects } from '../../src/services/stand-in/index.ts';
import type { Services } from '../../src/services/types.ts';

export const USER = { email: 'dana@example.com', password: 'a-password' };

type Overrides = { [K in 'auth' | 'projects' | 'analyses']?: Partial<Services[K]> };

/** The stand-ins, with single functions replaced. */
export function testServices({ auth, projects, analyses }: Overrides = {}) {
  const listeners = new Set<() => void>();
  const services: Services = {
    auth: { ...createStandInAuth(), ...auth },
    projects: { ...createStandInProjects(), ...projects },
    analyses: { ...createStandInAnalyses(), ...analyses },
    standIns: [],
    onSessionExpired: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { services, expireSession: () => listeners.forEach((listener) => listener()) };
}

function Address() {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
}

/** Opens the whole application at an address. */
export async function openApp(address: string, { signedIn = true, ...overrides }: Overrides & { signedIn?: boolean } = {}) {
  const { services, expireSession } = testServices(overrides);
  if (signedIn) await services.auth.signIn(USER);
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[address]}>
      <App services={services} />
      <Address />
    </MemoryRouter>,
  );
  const currentAddress = () => document.querySelector('[data-testid="address"]')?.textContent;
  return { user, services, expireSession, currentAddress };
}
