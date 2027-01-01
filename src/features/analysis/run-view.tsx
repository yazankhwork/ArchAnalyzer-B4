import type { Coverage } from '@archanalyzer/contracts';
import { Card, EmptyState, Notice, TextLink } from '../../shared/components/index.ts';
import { plural } from '../../shared/format.ts';
import { paths } from '../../shared/paths.ts';
import type { AnalysisRun } from '../../services/types.ts';
import { ResultCard, ScopeResults } from './results.tsx';

function CoverageNotice({ coverage }: { coverage: Coverage }) {
  if (coverage.complete) return null;
  const facts = [
    coverage.failedFiles.length > 0 && `${plural(coverage.failedFiles.length, 'file')} could not be read completely: ${coverage.failedFiles.slice(0, 5).join(', ')}${coverage.failedFiles.length > 5 ? ' …' : ''}`,
    coverage.missing > 0 && `${plural(coverage.missing, 'import')} without an existing file`,
    coverage.excluded > 0 && `${plural(coverage.excluded, 'import')} of files that were skipped`,
    coverage.unverified > 0 && `${plural(coverage.unverified, 'import')} that could not be checked`,
  ].filter((fact) => fact !== false);
  return (
    <Notice tone="warn" title="Part of the source code could not be analysed">
      <p>The values below may be incomplete.</p>
      {facts.length > 0 && <ul className="mt-1 list-disc pl-5">{facts.map((fact) => <li key={fact} className="break-words">{fact}</li>)}</ul>}
    </Notice>
  );
}

/** All results of one analysis. It shows what the engine returned and calculates nothing. */
export function RunView({ run }: { run: AnalysisRun }) {
  const { analysis, architecture, configuration } = run;

  // A configuration with an error has no results at all.
  if (analysis.errors.length > 0) {
    return (
      <Notice tone="error" title="There are no results, because a formula has an error">
        <ul className="list-disc pl-5">
          {analysis.errors.map((e) => (
            <li key={`${e.formulaKey}-${e.code}-${e.start}`}>{configuration.formulas.find((f) => f.key === e.formulaKey)?.name ?? e.formulaKey}: {e.message}</li>
          ))}
        </ul>
        <p className="mt-2"><TextLink to={paths.projectScreen(run.projectId, 'formulas')}>Open the formulas</TextLink></p>
      </Notice>
    );
  }

  const overall = analysis.results.filter((r) => r.scope === 'architecture');
  const ordered = [...overall].sort((a, b) => Number(b.formulaKey === configuration.headline) - Number(a.formulaKey === configuration.headline));

  return (
    <div className="space-y-6">
      <CoverageNotice coverage={architecture.coverage} />
      {analysis.results.length === 0 ? (
        <EmptyState title="No results">No formula is active, so nothing was calculated.</EmptyState>
      ) : (
        <section aria-labelledby="overall" className="space-y-3">
          <h2 id="overall" className="text-lg font-semibold">Whole project</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ordered.map((r) => <ResultCard key={r.formulaKey} run={run} result={r} main={r.formulaKey === configuration.headline} />)}
            <section aria-label="Findings" className="rounded-xl bg-panel px-5 py-4">
              <h3 className="text-sm font-normal text-muted">Findings</h3>
              <p className="mt-1 text-3xl font-bold text-heading">{analysis.findings.length}</p>
              <p className="mt-2 text-xs"><TextLink to={paths.projectScreen(run.projectId, 'findings')}>Open the findings</TextLink></p>
            </section>
          </div>
        </section>
      )}
      <ScopeResults run={run} scope="group" />
      <ScopeResults run={run} scope="tier" />
      <ScopeResults run={run} scope="component" />
      {analysis.results.length > 0 && (
        <Card title="About this analysis">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Source code', run.sourceLabel],
              ['Files analysed', String(architecture.coverage.analysedFiles)],
              ['Components', String(architecture.components.length)],
              ['Dependencies', String(architecture.dependencies.length)],
            ].map(([term, text]) => <div key={term}><dt className="text-muted">{term}</dt><dd className="break-words">{text}</dd></div>)}
          </dl>
        </Card>
      )}
    </div>
  );
}
