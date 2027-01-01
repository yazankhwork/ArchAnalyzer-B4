import { useParams, useSearchParams } from 'react-router';
import type { Formula, Outcome, Result, Step } from '@archanalyzer/contracts';
import { Badge, ButtonLink, Card, DataTable, ErrorState, LoadingState, Notice, PageHeader } from '../../shared/components/index.ts';
import { ApiError } from '../../services/api-error.ts';
import { DIRECTION_TEXT, formatDate, formatOutcome, NO_VALUE } from '../../shared/format.ts';
import { useProject } from '../../shared/hooks/project.ts';
import { useServices } from '../../shared/hooks/services.tsx';
import { useResource } from '../../shared/hooks/use-resource.ts';
import { paths } from '../../shared/paths.ts';
import { displayOf, formulaOf, placeName } from '../../shared/result-names.ts';
import type { AnalysisRun } from '../../services/types.ts';
import { calculationOrder, usedValues } from './steps.ts';

/** Not rounded: the reader must be able to calculate with it. */
const exact = (outcome: Outcome) => (!outcome.ok ? NO_VALUE : typeof outcome.value === 'boolean' ? (outcome.value ? 'Yes' : 'No') : String(outcome.value));

const CODE = 'rounded bg-app px-1.5 py-0.5 font-mono text-sm break-words text-fg';

export function ExplanationPage() {
  const project = useProject();
  const { analysisId = '' } = useParams();
  const [search] = useSearchParams();
  const { analyses } = useServices();
  const formulaKey = search.get('formula') ?? '';
  const scopeId = search.get('place') ?? '';

  const page = useResource(`explanation:${project.id}:${analysisId}:${formulaKey}:${scopeId}`, async (signal) => {
    const run = await analyses.get(project.id, analysisId, signal);
    const result = run.analysis.results.find((r) => r.formulaKey === formulaKey && r.scopeId === scopeId);
    if (!result) throw new ApiError('http', 'This analysis has no such value.', { status: 404 });
    return { run, result, step: await analyses.explain(project.id, analysisId, formulaKey, scopeId, signal) };
  });

  const back = <ButtonLink to={paths.analysis(project.id, analysisId)}>Back to the analysis</ButtonLink>;
  if (page.status === 'loading') return <><PageHeader title="Explanation" /><LoadingState label="Loading the explanation…" /></>;
  if (page.status === 'error') return <div className="space-y-6"><PageHeader title="Explanation" /><ErrorState title="The explanation could not be loaded" error={page.error} onRetry={page.reload} actions={back} /></div>;

  const { run, result, step } = page.data;
  const formula = formulaOf(run, result);
  return (
    <div className="space-y-6">
      <PageHeader title={formula?.name ?? result.formulaKey} subtitle={`${placeName(run.architecture, result.scope, result.scopeId)}, analysis of ${formatDate(run.createdAt)}`} actions={back} />
      <ResultCard result={result} formula={formula} run={run} />
      {formula && (
        <Card title="Formula">
          <p><code className={CODE}>{formula.expression}</code></p>
          <p className="text-sm text-muted">Version: {formula.versionId}</p>
        </Card>
      )}
      <ValuesCard run={run} step={step} />
      <StepsCard run={run} step={step} />
    </div>
  );
}

function ResultCard({ run, result, formula }: { run: AnalysisRun; result: Result; formula: Formula | undefined }) {
  const { outcome, label, used, total, warnings } = result;
  const shown = formatOutcome(outcome, displayOf(formula));
  const isRounded = outcome.ok && typeof outcome.value === 'number' && shown.replaceAll(',', '').split(' ')[0] !== String(outcome.value);
  const cause = !outcome.ok && outcome.causeFormula;
  return (
    <Card title="Result">
      <p className={`flex flex-wrap items-center gap-3 text-3xl font-bold ${outcome.ok ? 'text-heading' : 'text-muted'}`}>{shown}{label && <Badge>{label}</Badge>}</p>
      {isRounded && <p className="text-sm text-muted">Rounded for display. Exact value: {exact(outcome)}</p>}
      {!outcome.ok && (
        <Notice tone="warn" title="Why there is no value">
          {outcome.reason}.{cause && ` This comes from the formula "${run.configuration.formulas.find((f) => f.key === cause)?.name ?? cause}".`} It is not the same as 0.
        </Notice>
      )}
      <div className="space-y-1 text-sm text-muted">
        <p>{DIRECTION_TEXT[result.direction]}.</p>
        {label && formula && <p>{rangeText(formula, label)}</p>}
        {!label && outcome.ok && formula?.kind === 'metric' && <p>No ranges are set for this formula, so the value has no label.</p>}
        {used !== null && total !== null && <p>{used} of {total} values were used. Places without a value were left out.</p>}
        {warnings.map((warning) => <p key={warning} className="text-notice">Warning: {warning}</p>)}
      </div>
    </Card>
  );
}

/** "Range B" means: more than 4. */
function rangeText({ bands }: Formula, label: string): string {
  const index = bands.findIndex((band) => band.label === label);
  const band = bands[index];
  if (!band) return '';
  const from = bands[index - 1]?.upTo ?? null;
  const limits = [from !== null && `more than ${from}`, band.upTo !== null && `up to ${band.upTo}`].filter(Boolean).join(' and ');
  return `"${label}" means: ${limits || 'every value'}. The ranges were set by a user.`;
}

function ValuesCard({ run, step }: { run: AnalysisRun; step: Step }) {
  const rows = usedValues(step).map(({ step: value, source, owner }) => {
    const shared = { id: `${source.type}-${value.text}-${source.type === 'measurement' ? source.scopeId : owner?.versionId}`, value, name: value.text };
    if (source.type === 'parameter') {
      const formula = run.configuration.formulas.find((f) => f.key === owner?.key && f.versionId === owner.versionId);
      const kind = formula?.parameters.find((p) => p.name === source.name)?.kind ?? 'parameter';
      return { ...shared, meaning: `A ${kind} set in the formula${formula ? ` "${formula.name}"` : ''}` };
    }
    const definition = run.catalogue.find((d) => d.id === source.id);
    const place = definition ? placeName(run.architecture, definition.scope, source.scopeId) : source.scopeId;
    return { ...shared, meaning: definition ? `${definition.description} (${place})` : `Measurement of ${place}` };
  });
  if (rows.length === 0) return null;
  return (
    <Card title="Values used">
      <DataTable
        caption="Values used"
        rows={rows}
        rowKey={(r) => r.id}
        columns={[
          { key: 'name', header: 'Name', cell: (r) => <code className={CODE}>{r.name}</code> },
          { key: 'value', header: 'Value', cell: (r) => <strong>{exact(r.value.outcome)}</strong> },
          { key: 'meaning', header: 'Meaning', cell: (r) => <span className="text-muted">{r.meaning}{!r.value.outcome.ok && `. ${r.value.outcome.reason}`}</span> },
        ]}
      />
    </Card>
  );
}

function StepsCard({ run, step: root }: { run: AnalysisRun; step: Step }) {
  return (
    <Card title="Calculation, step by step">
      <ol className="space-y-4">
        {calculationOrder(root).map((step, index) => {
          const { source, outcome } = step;
          const formula = source?.type === 'formula' ? run.configuration.formulas.find((f) => f.key === source.key && f.versionId === source.versionId) : undefined;
          const place = source?.type === 'formula' && formula ? placeName(run.architecture, formula.scope, source.scopeId) : '';
          return (
            <li key={index} className="flex gap-3">
              <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-active text-xs font-semibold text-primary-fg">{index + 1}</span>
              <div className="min-w-0 space-y-1.5">
                {formula && <p className="text-sm font-semibold">{step === root ? 'Result' : `${formula.name} of ${place}`}</p>}
                <p><code className={CODE}>{step.text}</code></p>
                <p className="flex flex-wrap items-center gap-2">
                  <code className={CODE}>{step.withNumbers}</code><span>=</span><strong className={outcome.ok ? '' : 'text-notice'}>{exact(outcome)}</strong>
                </p>
                {!outcome.ok && <p className="text-sm text-notice">{outcome.reason}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
