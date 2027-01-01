import { screen, waitFor, within } from '@testing-library/react';
import * as example from '@archanalyzer/contracts/examples';
import { describe, expect, it } from 'vitest';
import { createStandInAnalyses, exampleRun } from '../../src/services/stand-in/index.ts';
import type { AnalysisRun } from '../../src/services/types.ts';
import { openApp } from './helpers.tsx';

const run = (change: Partial<Parameters<typeof exampleRun>[0]> = {}) =>
  exampleRun({
    id: 'r1', projectId: 'example-complete', createdAt: '2026-12-30T10:00:00.000Z', outdated: false,
    source: example.completeAnalysis, configuration: example.configurationBefore, analysis: example.analysisBefore, ...change,
  });
const open = (runs: AnalysisRun[], address = '/projects/example-complete/analysis') => openApp(address, { analyses: createStandInAnalyses({ runs }) });
const row = async (name: string) => within((await screen.findByRole('rowheader', { name })).closest('tr') as HTMLElement);

describe('analysis dashboard', () => {
  it('shows the main result with the number of values used and its warnings', async () => {
    await open([run()]);
    const card = within(await screen.findByRole('region', { name: 'Example average (main result)' }));
    expect(card.getByText('2', { exact: true })).toBeVisible();
    expect(card.getByText('2 of 5 values used')).toBeVisible();
    expect(card.getByText('Warning: 3 of 5 groups have no value')).toBeVisible();
    expect(within(screen.getByRole('region', { name: 'Findings' })).getByText('2')).toBeVisible();
  });

  it('shows every example result in its row, and a missing value never as zero', async () => {
    await open([run()]);
    const tasks = await row('Tasks');
    expect(tasks.getByRole('link', { name: '3. Explain Example ratio of Tasks' })).toBeVisible();
    expect(tasks.getByRole('link', { name: '8 points. Explain Example sum of Tasks' })).toBeVisible();
    expect(tasks.getByText('Range B')).toBeVisible();
    expect(tasks.getByRole('link', { name: 'Yes. Explain Example limit of Tasks' })).toBeVisible();
    const shared = await row('Shared');
    expect(shared.getByRole('link', { name: 'No value. Explain Example ratio of Shared' })).toBeVisible();
    expect(shared.getByText('Division by zero')).toBeVisible();
    expect(shared.queryByText('0')).not.toBeInTheDocument();
  });

  it('names the formula that caused a missing value', async () => {
    const analysis = structuredClone(example.analysisBefore);
    const average = analysis.results.find((r) => r.formulaKey === 'example_average');
    if (average) average.outcome = { ok: false, reason: 'No group has a value', causeFormula: 'example_ratio' };
    await open([run({ analysis })]);
    const card = within(await screen.findByRole('region', { name: 'Example average (main result)' }));
    expect(card.getByText('No value')).toBeVisible();
    expect(card.getByText('No group has a value (in "Example ratio")')).toBeVisible();
  });

  it('marks outdated results and calculates again without an upload', async () => {
    const { user } = await open([run({ outdated: true })]);
    expect(await screen.findByText('These results are outdated')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Calculate again' }));
    await waitFor(() => expect(screen.queryByText('These results are outdated')).not.toBeInTheDocument());
    expect(screen.getByText(/were calculated again/)).toBeVisible();
  });

  it('warns about incomplete source code', async () => {
    await openApp('/projects/example-incomplete/analysis');
    expect(await screen.findByText('Part of the source code could not be analysed')).toBeVisible();
    expect(screen.getByText(/1 file could not be read completely: src\/broken.ts/)).toBeVisible();
    expect(screen.getByText('3 imports that could not be checked')).toBeVisible();
    expect((await row('App')).getByText(`Warning: ${example.coverageWarning}`)).toBeVisible();
  });

  it('shows formula errors instead of results', async () => {
    await open([run({ configuration: example.invalidConfiguration, analysis: example.analysisWithErrors })]);
    expect(await screen.findByRole('alert')).toHaveTextContent(example.formulaErrors[0]?.message ?? 'missing example');
    expect(screen.queryByRole('region', { name: 'Findings' })).not.toBeInTheDocument();
  });

  it('leads to the source code when there is no analysis', async () => {
    await openApp('/projects/example-new/analysis');
    expect(await screen.findByRole('link', { name: 'Add source code' })).toHaveAttribute('href', '/projects/example-new/source');
  });

  it('stays usable with many rows', async () => {
    const source = { ...example.completeAnalysis, architecture: example.largeArchitecture };
    const first = example.analysisBefore.results[9];
    if (!first) throw new Error('missing example');
    const results = example.largeArchitecture.components.map((c) => ({ ...first, scope: 'component' as const, scopeId: c.id }));
    const { user } = await open([run({ source, analysis: { ...example.analysisBefore, results } })]);
    await screen.findByText('25 of 100 shown');
    await user.type(screen.getByLabelText('Search components'), 'c099');
    expect(screen.getAllByRole('rowheader')).toHaveLength(1);
    await user.clear(screen.getByLabelText('Search components'));
    await user.click(screen.getByRole('button', { name: 'Show all' }));
    expect(screen.getAllByRole('rowheader')).toHaveLength(100);
  });
});

describe('history', () => {
  it('lists the analyses and opens an old one with its old values', async () => {
    const { user, currentAddress } = await openApp('/projects/example-complete/history');
    const table = await screen.findByRole('table', { name: 'Analyses, newest first' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Newest');
    await user.click(within(rows[1] as HTMLElement).getByRole('link'));
    expect(await screen.findByText('You are looking at an earlier analysis')).toBeVisible();
    expect(currentAddress()).toBe('/projects/example-complete/analysis/run-1');
    expect(within(screen.getByRole('region', { name: 'Example average (main result)' })).getByText('4')).toBeVisible();
    // An old result is never called outdated and cannot be calculated again.
    expect(screen.queryByText('These results are outdated')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Calculate again' })).not.toBeInTheDocument();
  });

  it('calculating again adds an analysis and keeps the old one unchanged', async () => {
    const { user, services } = await openApp('/projects/example-complete/analysis');
    const before = await services.analyses.get('example-complete', 'run-2');
    await user.click(await screen.findByRole('button', { name: 'Calculate again' }));
    await screen.findByText(/were calculated again/);
    await user.click(screen.getByRole('link', { name: 'History' }));
    await waitFor(() => expect(screen.getAllByRole('rowheader')).toHaveLength(3));
    expect(await services.analyses.get('example-complete', 'run-2')).toEqual(before);
  });
});
