import { Navigate, Route, Routes } from 'react-router';
import { LoginPage, RegisterPage } from '../features/auth/index.ts';
import { AnalysisPage } from '../features/analysis/index.ts';
import { ExplanationPage } from '../features/explanation/index.ts';
import { ProjectsPage } from '../features/projects/index.ts';
import type { Services } from '../services/types.ts';
import { ButtonLink, EmptyState, PageHeader } from '../shared/components/index.ts';
import { MessagesProvider } from '../shared/hooks/messages.tsx';
import { ServicesProvider } from '../shared/hooks/services.tsx';
import { SessionProvider } from '../shared/hooks/session.tsx';
import { ThemeProvider } from '../shared/hooks/theme.tsx';
import { paths } from '../shared/paths.ts';
import { ComponentGallery } from './component-gallery.tsx';
import { RequireGuest, RequireUser } from './guards.tsx';
import { AppLayout, AuthLayout, ProjectLayout } from './layouts.tsx';
import { LEGACY_PATH, LegacyHost } from './legacy-host.tsx';
import { PROJECT_SCREENS, type ProjectScreen } from './project-screens.tsx';

const PendingScreen = ({ screen }: { screen: ProjectScreen }) => (
  <div className="space-y-6">
    <PageHeader title={screen.label} />
    <EmptyState title="This screen is not ready yet">{screen.purpose}</EmptyState>
  </div>
);

const NotFound = () => (
  <div className="space-y-6">
    <PageHeader title="Page not found" />
    <EmptyState title="There is no page with this address" actions={<ButtonLink variant="primary" to={paths.projects}>My projects</ButtonLink>} />
  </div>
);

/** Everything except the router, which main.tsx and the tests choose themselves. */
export function App({ services }: { services: Services }) {
  return (
    <ServicesProvider services={services}>
      <ThemeProvider>
        <SessionProvider>
          <MessagesProvider>
            <Routes>
              {import.meta.env.DEV && <Route path="components" element={<ComponentGallery />} />}
              <Route element={<RequireGuest />}>
                <Route element={<AuthLayout />}>
                  <Route path="login" element={<LoginPage />} />
                  <Route path="register" element={<RegisterPage />} />
                </Route>
              </Route>
              <Route element={<RequireUser />}>
                <Route element={<AppLayout />}>
                  <Route index element={<Navigate to={paths.projects} replace />} />
                  <Route path="projects" element={<ProjectsPage />} />
                  <Route path="projects/:projectId" element={<ProjectLayout />}>
                    <Route index element={<Navigate to="analysis" replace />} />
                    {PROJECT_SCREENS.map((screen) => <Route key={screen.key} path={`${screen.key}/*`} element={screen.element ?? <PendingScreen screen={screen} />} />)}
                    <Route path="analysis/:analysisId" element={<AnalysisPage />} />
                    <Route path="analysis/:analysisId/explanation" element={<ExplanationPage />} />
                    <Route path="*" element={<NotFound />} />
                  </Route>
                  <Route path={`${LEGACY_PATH.slice(1)}/*`} element={<LegacyHost />} />
                  <Route path="*" element={<NotFound />} />
                </Route>
              </Route>
            </Routes>
          </MessagesProvider>
        </SessionProvider>
      </ThemeProvider>
    </ServicesProvider>
  );
}
