import { useState } from 'react';
import type { Result, Scope } from '@archanalyzer/contracts';
import { Badge, Button, Card, DataTable, MetricCard, TextField, TextLink } from '../../shared/components/index.ts';
import { DIRECTION_TEXT, formatOutcome } from '../../shared/format.ts';
import { paths } from '../../shared/paths.ts';
import type { AnalysisRun } from '../../services/types.ts';
import { displayOf, formulaOf, placeName, SCOPE_NOUN, SCOPE_TITLE } from '../../shared/result-names.ts';

const nameOf = (run: AnalysisRun, result: Result) => formulaOf(run, result)?.name ?? result.formulaKey;

/** Everything a reader must know about a value: why it is missing, what it is based on, and warnings. */
function ResultNotes({ run, result }: { run: AnalysisRun; result: Result }) {
  const { outcome, used, total, warnings } = result;
  const cause = !outcome.ok && outcome.causeFormula ? run.configuration.formulas.find((f) => f.key === outcome.causeFormula)?.name ?? outcome.causeFormula : null;
  return (
    <>
      {!outcome.ok && <p>{outcome.reason}{cause && ` (in "${cause}")`}</p>}
      {used !== null && total !== null && <p>{used} of {total} values used</p>}
      {warnings.map((warning) => <p key={warning} className="text-notice">Warning: {warning}</p>)}
    </>
  );
}

/** One card for each result of the whole project. */
export function ResultCard({ run, result, main = false }: { run: AnalysisRun; result: Result; main?: boolean }) {
  const formula = formulaOf(run, result);
  const name = nameOf(run, result);
  return (
    <MetricCard label={main ? `${name} (main result)` : name} value={formatOutcome(result.outcome, displayOf(formula))} missing={!result.outcome.ok}>
      {result.label && <p><Badge>{result.label}</Badge></p>}
      <ResultNotes run={run} result={result} />
      <p>{DIRECTION_TEXT[result.direction]}</p>
      <p><TextLink to={paths.explanation(run.projectId, run.id, result.formulaKey, result.scopeId)} aria-label={`Explain ${name}`}>Explain this value</TextLink></p>
    </MetricCard>
  );
}

const PAGE = 25;

/** One row for each group, tier or component, and one column for each formula. */
export function ScopeResults({ run, scope }: { run: AnalysisRun; scope: Exclude<Scope, 'architecture'> }) {
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const results = run.analysis.results.filter((r) => r.scope === scope);
  if (results.length === 0) return null;

  const formulas = [...new Map(results.map((r) => [r.formulaKey, r])).values()];
  const byCell = new Map(results.map((r) => [`${r.formulaKey}\n${r.scopeId}`, r]));
  const places = [...new Set(results.map((r) => r.scopeId))].map((id) => ({ id, name: placeName(run.architecture, scope, id) }));
  const found = places.filter((p) => `${p.name}\n${p.id}`.toLowerCase().includes(query.trim().toLowerCase()));
  const shown = showAll ? found : found.slice(0, PAGE);
  const title = SCOPE_TITLE[scope];

  return (
    <Card title={title}>
      {places.length > PAGE && <TextField label={`Search ${title.toLowerCase()}`} type="search" value={query} onChange={setQuery} />}
      <DataTable
        caption={`Results: ${title.toLowerCase()}`}
        rows={shown}
        rowKey={(p) => p.id}
        columns={[
          { key: 'place', header: SCOPE_NOUN[scope], cell: (p) => <span className="break-words">{p.name}</span> },
          ...formulas.map((column) => ({
            key: column.formulaKey,
            header: nameOf(run, column),
            cell: (p: { id: string; name: string }) => {
              const result = byCell.get(`${column.formulaKey}\n${p.id}`);
              if (!result) return <span className="text-muted">Not calculated</span>;
              const value = formatOutcome(result.outcome, displayOf(formulaOf(run, result)));
              return (
                <div className="min-w-32 space-y-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <TextLink
                      to={paths.explanation(run.projectId, run.id, result.formulaKey, result.scopeId)}
                      aria-label={`${value}. Explain ${nameOf(run, result)} of ${p.name}`}
                      className={result.outcome.ok ? 'font-semibold' : ''}
                    >
                      {value}
                    </TextLink>
                    {result.label && <Badge>{result.label}</Badge>}
                  </p>
                  <div className="text-xs text-muted"><ResultNotes run={run} result={result} /></div>
                </div>
              );
            },
          })),
        ]}
      />
      {found.length === 0 && <p className="text-sm text-muted">Nothing contains this text.</p>}
      {found.length > shown.length && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
          <span>{shown.length} of {found.length} shown</span>
          <Button size="sm" onClick={() => setShowAll(true)}>Show all</Button>
        </div>
      )}
    </Card>
  );
}
