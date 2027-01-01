import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { EmptyState, ErrorState, LoadingState, Notice, TextLink } from '../shared/components/index.ts';
import { useMessages } from '../shared/hooks/messages.tsx';
import { useResource } from '../shared/hooks/use-resource.ts';
import { paths } from '../shared/paths.ts';
import { createStore, FEATURES, hrefFor, initializeRepositories, matchRoute, type HrefFor, type LegacyRepositories } from './legacy-modules.js';

export const LEGACY_PATH = '/old';
const SAMPLE = 'online-store';
const TABS = [['editor', 'Editor'], ['analysis', 'Analysis'], ['recommendations', 'Recommendations'], ['simulation', 'Proposed Architecture']] as const;

/** One state for the whole visit, so that editor drafts survive changing the tab. */
const store = createStore();
let repositories: Promise<LegacyRepositories> | null = null;
const loadRepositories = () =>
  (repositories ??= initializeRepositories({ baseUrl: import.meta.env.BASE_URL, documentUrl: document.baseURI }).catch((error: unknown) => {
    repositories = null; // so that "Try again" loads them again
    throw error;
  }));

/** The old screens link to each other. Their project list and login are replaced by the new ones. */
const isReplaced = (name: string) => ['projects', 'login', 'register'].includes(name);
const hostedHref: HrefFor = (name, params, query) => (isReplaced(name) ? `#${paths.projects}` : `#${LEGACY_PATH}${hrefFor(name, params, query).slice(1)}`);

/**
 * Shows the HW1 screens that have no replacement yet, with their sample data.
 * They know nothing about React: each one draws into an empty element.
 */
export function LegacyHost() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { show } = useMessages();
  const data = useResource('legacy', loadRepositories);
  const outlet = useRef<HTMLDivElement>(null);
  const [refreshes, setRefreshes] = useState(0);

  const address = `${pathname.slice(LEGACY_PATH.length)}${search}`;
  const match = matchRoute(`#${address}`);
  const project = match.status === 'matched' && match.params.id ? data.data?.projects.get(match.params.id) ?? null : null;

  const actions = useRef({ navigate, show });
  useEffect(() => {
    actions.current = { navigate, show };
  });

  useEffect(() => {
    const container = outlet.current;
    const route = matchRoute(`#${address}`);
    if (!container || !data.data || !project || route.status !== 'matched') return;
    document.title = `${route.route.title} (HW1)`;
    store.setState({ route });
    const showMessage = (text: string, tone = 'success') => actions.current.show(text, { tone: tone === 'success' ? 'success' : 'error' });
    const cleanup = FEATURES[route.route.feature]?.mount(container, {
      route, project, store,
      repositories: data.data,
      hrefFor: hostedHref,
      showMessage,
      // The old screens pass the addresses that hostedHref gave them, without "#".
      navigate: (path: string, { message, tone = 'success' }: { message?: string; tone?: string } = {}) => {
        if (message) actions.current.show(message, { tone: tone === 'success' ? 'success' : 'error', afterNavigation: true });
        void actions.current.navigate(path);
      },
      refresh: () => setRefreshes((n) => n + 1),
    });
    return () => {
      cleanup?.();
      container.replaceChildren();
    };
  }, [address, data.data, project, refreshes]);

  if (address === '' || address === '/') return <Navigate to={`${LEGACY_PATH}${paths.projectScreen(SAMPLE, 'analysis')}`} replace />;
  if (match.status === 'redirect') return <Navigate to={`${LEGACY_PATH}${match.to}`} replace />;
  if (match.status === 'matched' && isReplaced(match.name)) return <Navigate to={paths.projects} replace />;
  if (data.status === 'loading') return <LoadingState />;
  if (data.status === 'error') return <ErrorState title="The old screens could not be loaded" error={data.error} onRetry={data.reload} />;
  if (!project) return <EmptyState title="Page not found" actions={<TextLink to={LEGACY_PATH}>Old HW1 screens</TextLink>} />;
  return (
    <div className="space-y-5">
      <Notice tone="example" title="Old HW1 prototype">These screens show fixed sample values, not results of an analysis. They will be removed when the new screens are finished.</Notice>
      <nav aria-label="Old HW1 screens">
        <ul className="flex flex-wrap gap-4 text-sm">
          {TABS.map(([name, label]) => <li key={name}><Link className="text-link hover:underline" to={hostedHref(name, { id: project.id }).slice(1)}>{label}</Link></li>)}
        </ul>
      </nav>
      <div ref={outlet} />
    </div>
  );
}
