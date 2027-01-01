import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Button, ButtonLink, EmptyState, ErrorState, LoadingState, Notice, PageHeader } from '../../shared/components/index.ts';
import { errorMessage } from '../../services/api-error.ts';
import { formatDate } from '../../shared/format.ts';
import { useMessages } from '../../shared/hooks/messages.tsx';
import { useProject } from '../../shared/hooks/project.ts';
import { useServices } from '../../shared/hooks/services.tsx';
import { useResource } from '../../shared/hooks/use-resource.ts';
import { paths } from '../../shared/paths.ts';
import { RunView } from './run-view.tsx';

/** Shows the newest analysis, or the one named in the address. */
export function AnalysisPage() {
  const project = useProject();
  const { analysisId } = useParams();
  const { analyses } = useServices();
  const { show } = useMessages();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  const page = useResource(`analysis:${project.id}:${analysisId ?? 'newest'}`, async (signal) => {
    const list = await analyses.list(project.id, signal);
    const id = analysisId ?? list[0]?.id;
    return { newestId: list[0]?.id ?? null, run: id === undefined ? null : await analyses.get(project.id, id, signal) };
  });

  async function recalculate() {
    setBusy(true);
    try {
      await analyses.recalculate(project.id);
      show('The results were calculated again. The earlier analysis is in the history.', { afterNavigation: analysisId !== undefined });
      if (analysisId === undefined) page.reload();
      else await navigate(paths.analysis(project.id));
    } catch (error) {
      show(errorMessage(error), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const run = page.data?.run ?? null;
  const isOld = run !== null && run.id !== page.data?.newestId;
  const again = <Button variant="primary" busy={busy} busyLabel="Calculating…" onClick={() => void recalculate()}>Calculate again</Button>;

  return (
    <div className="space-y-6">
      <PageHeader title="Analysis" subtitle={run ? `${isOld ? 'Earlier analysis' : 'Newest analysis'} of ${formatDate(run.createdAt)}` : project.name} actions={run && !isOld && again} />
      {page.status === 'loading' && <LoadingState label="Loading the analysis…" />}
      {page.status === 'error' && (
        <ErrorState title="The analysis could not be loaded" error={page.error} onRetry={page.reload} actions={analysisId && <ButtonLink to={paths.history(project.id)}>Open the history</ButtonLink>} />
      )}
      {page.status === 'ready' && !run && (
        <EmptyState title="No analysis yet" actions={<ButtonLink variant="primary" to={paths.projectScreen(project.id, 'source')}>Add source code</ButtonLink>}>
          Add the source code of this project. The results will appear here after the analysis.
        </EmptyState>
      )}
      {run && isOld && (
        <Notice title="You are looking at an earlier analysis" actions={<ButtonLink size="sm" to={paths.analysis(project.id)}>Open the newest</ButtonLink>}>
          It shows the values, formulas and groups of that time. Later changes do not affect it.
        </Notice>
      )}
      {run && !isOld && run.outdated && (
        <Notice tone="warn" title="These results are outdated">The groups or formulas were changed after this analysis. Calculate again to see the current values. No new upload is needed.</Notice>
      )}
      {run && <RunView run={run} />}
    </div>
  );
}
