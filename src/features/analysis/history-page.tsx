import { Badge, ButtonLink, Card, DataTable, EmptyState, ErrorState, LoadingState, PageHeader, TextLink } from '../../shared/components/index.ts';
import { formatDate, formatOutcome } from '../../shared/format.ts';
import { useProject } from '../../shared/hooks/project.ts';
import { useServices } from '../../shared/hooks/services.tsx';
import { useResource } from '../../shared/hooks/use-resource.ts';
import { paths } from '../../shared/paths.ts';
import type { AnalysisSummary } from '../../services/types.ts';

function MainResult({ item: { headline, errorCount } }: { item: AnalysisSummary }) {
  if (errorCount > 0) return <span className="text-danger">Formula error, no results</span>;
  if (!headline) return <span className="text-muted">No main formula chosen</span>;
  return (
    <div className="min-w-32 space-y-1">
      <p className="flex flex-wrap items-center gap-2"><span className={headline.outcome.ok ? 'font-semibold' : 'text-muted'}>{formatOutcome(headline.outcome, headline)}</span>{headline.label && <Badge>{headline.label}</Badge>}</p>
      <p className="text-xs text-muted">{headline.name}{!headline.outcome.ok && `: ${headline.outcome.reason}`}</p>
    </div>
  );
}

export function HistoryPage() {
  const project = useProject();
  const { analyses } = useServices();
  const list = useResource(`history:${project.id}`, (signal) => analyses.list(project.id, signal));
  const newestId = list.data?.[0]?.id;

  return (
    <div className="space-y-6">
      <PageHeader title="History" subtitle="Earlier analyses keep their values and formulas" />
      {list.status === 'loading' && <LoadingState label="Loading the history…" />}
      {list.status === 'error' && <ErrorState title="The history could not be loaded" error={list.error} onRetry={list.reload} />}
      {list.status === 'ready' && list.data.length === 0 && (
        <EmptyState title="No analyses yet" actions={<ButtonLink variant="primary" to={paths.projectScreen(project.id, 'source')}>Add source code</ButtonLink>}>Each analysis of this project will be listed here.</EmptyState>
      )}
      {list.status === 'ready' && list.data.length > 0 && (
        <Card>
          <DataTable
            caption="Analyses, newest first"
            rows={list.data}
            rowKey={(a) => a.id}
            columns={[
              { key: 'date', header: 'Date', cell: (a) => <TextLink to={a.id === newestId ? paths.analysis(project.id) : paths.analysis(project.id, a.id)} className="whitespace-nowrap">{formatDate(a.createdAt)}</TextLink> },
              { key: 'state', header: 'State', cell: (a) => <Badge>{a.id !== newestId ? 'Earlier' : a.outdated ? 'Newest, outdated' : 'Newest'}</Badge> },
              { key: 'result', header: 'Main result', cell: (a) => <MainResult item={a} /> },
              { key: 'findings', header: 'Findings', cell: (a) => (a.errorCount > 0 ? <span className="text-muted">None calculated</span> : a.findingCount) },
              { key: 'source', header: 'Source code', cell: (a) => <span className="break-words text-muted">{a.sourceLabel}</span> },
            ]}
          />
        </Card>
      )}
    </div>
  );
}
