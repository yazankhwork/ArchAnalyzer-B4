import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useParams } from 'react-router';
import { APP_NAME, Button, ButtonLink, ErrorState, LoadingState, Notice } from '../shared/components/index.ts';
import { errorMessage, isNotFound } from '../services/api-error.ts';
import { useMessages } from '../shared/hooks/messages.tsx';
import { useServices } from '../shared/hooks/services.tsx';
import { useSession } from '../shared/hooks/session.tsx';
import { useTheme } from '../shared/hooks/theme.tsx';
import { useResource } from '../shared/hooks/use-resource.ts';
import { paths } from '../shared/paths.ts';
import { ErrorBoundary } from './error-boundary.tsx';
import { PROJECT_SCREENS } from './project-screens.tsx';

function ThemeButton() {
  const { theme, toggleTheme } = useTheme();
  const other = theme === 'dark' ? 'light' : 'dark';
  return <Button size="sm" aria-label={`Switch to ${other} mode`} onClick={toggleTheme}>{other === 'dark' ? 'Dark mode' : 'Light mode'}</Button>;
}

/** Always in the page, so that screen readers announce a new message. */
function MessageArea() {
  const { message, dismiss } = useMessages();
  return (
    <div role="status" aria-live="polite" className="empty:hidden">
      {message && <Notice tone={message.tone} actions={<Button size="sm" variant="ghost" aria-label="Dismiss message" onClick={dismiss}>Dismiss</Button>}>{message.text}</Notice>}
    </div>
  );
}

/** Example data must never look like real results. */
function ExampleNotice() {
  const { standIns } = useServices();
  if (standIns.length === 0) return null;
  const text = { auth: 'accounts', projects: 'projects', analyses: 'analysis results' };
  return <Notice tone="example">Example data: the {new Intl.ListFormat('en').format(standIns.map((name) => text[name]))} in this application are not real.</Notice>;
}

export function AuthLayout() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center gap-5 px-4 py-10">
      <p className="text-center text-3xl font-bold text-link">{APP_NAME}</p>
      <ExampleNotice />
      <MessageArea />
      <div className="rounded-xl bg-panel p-6 sm:p-8"><Outlet /></div>
      <div className="text-center"><ThemeButton /></div>
    </main>
  );
}

export function AppLayout() {
  const { state, signOut } = useSession();
  const { show } = useMessages();
  const { pathname } = useLocation();
  const [busy, setBusy] = useState(false);

  async function leave() {
    setBusy(true);
    try {
      await signOut();
    } catch (error) {
      show(`You are still signed in. ${errorMessage(error)}`, { tone: 'error' });
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main-content"
        // The address holds the route, so the link must not change it.
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-fg"
      >
        Skip to main content
      </a>
      <header className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 pt-5 sm:px-6">
        <Link to={paths.projects} className="rounded-md text-xl font-bold text-heading">{APP_NAME}</Link>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span className="max-w-48 truncate" title={state.user?.email}>{state.user?.name}</span>
          <Button size="sm" busy={busy} busyLabel="Signing out…" onClick={() => void leave()}>Sign out</Button>
          <ThemeButton />
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-6 sm:px-6">
        <ExampleNotice />
        <MessageArea />
        <ErrorBoundary key={pathname}><Outlet /></ErrorBoundary>
      </main>
      <footer className="px-4 py-4 text-center text-xs text-muted">
        {APP_NAME}, Team B4. Source code is never executed. <Link to="/old" className="underline">Old HW1 screens</Link>
      </footer>
    </div>
  );
}

const TAB = 'inline-flex items-center rounded-lg px-4 py-2 text-sm font-medium';

/** Loads the project in the address and shows its tabs. Screens read it with useProject(). */
export function ProjectLayout() {
  const { projectId = '' } = useParams();
  const { projects } = useServices();
  const project = useResource(`project:${projectId}`, (signal) => projects.get(projectId, signal));

  if (project.status === 'loading') return <LoadingState label="Loading the project…" />;
  if (project.status === 'error') {
    const missing = isNotFound(project.error);
    return (
      <ErrorState
        title={missing ? 'Project not found' : 'The project could not be loaded'}
        error={project.error}
        {...(missing ? {} : { onRetry: project.reload })}
        actions={<ButtonLink to={paths.projects}>My projects</ButtonLink>}
      />
    );
  }
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <p className="text-sm break-words text-muted"><Link to={paths.projects} className="text-link hover:underline">My projects</Link> / <span className="font-semibold text-fg">{project.data.name}</span></p>
        <nav aria-label="Project">
          <ul className="flex flex-wrap gap-2">
            {PROJECT_SCREENS.map(({ key, label }) => (
              <li key={key}>
                <NavLink to={paths.projectScreen(projectId, key)} className={({ isActive }) => `${TAB} ${isActive ? 'bg-active text-primary-fg' : 'bg-panel text-fg hover:bg-panel-raised'}`}>{label}</NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <Outlet context={project.data} />
    </div>
  );
}
