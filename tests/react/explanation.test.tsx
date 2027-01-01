import { screen, within } from '@testing-library/react';
import * as example from '@archanalyzer/contracts/examples';
import { describe, expect, it } from 'vitest';
import { calculationOrder, usedValues } from '../../src/features/explanation/steps.ts';
import { paths } from '../../src/shared/paths.ts';
import { openApp } from './helpers.tsx';

const open = (formula: string, place: string) => openApp(paths.explanation('example-complete', 'run-2', formula, place));
const steps = () => within(screen.getByRole('region', { name: 'Calculation, step by step' })).getAllByRole('listitem').map((li) => li.textContent);

describe('explanation', () => {
  it('lets a reader repeat the calculation: values first, then each step, then the result', async () => {
    await open('example_sum', 'group:tasks');
    await screen.findByRole('heading', { level: 1, name: 'Example sum' });
    const values = within(screen.getByRole('table', { name: 'Values used' })).getAllByRole('row').slice(1).map((r) => r.textContent);
    expect(values).toEqual([
      'a1A weight set in the formula "Example sum"',
      'component_count2Components in the group (Tasks)',
      'b2A weight set in the formula "Example sum"',
      'dependencies_outgoing3Dependencies from the group to another group (Tasks)',
    ]);
    expect(steps()).toEqual([
      '1a * component_count1 * 2=2',
      '2b * dependencies_outgoing2 * 3=6',
      '3Resulta * component_count + b * dependencies_outgoing2 + 6=8',
    ]);
    expect(screen.getByText('"Range B" means: more than 4. The ranges were set by a user.')).toBeVisible();
    expect(screen.getByText('Version: example_sum-1')).toBeVisible();
  });

  it('explains a formula that uses another formula', async () => {
    await open('example_average', 'architecture');
    await screen.findByRole('heading', { level: 1, name: 'Example average' });
    expect(steps()).toEqual([
      '1Example ratio of Tasksfactor * dependencies_outgoing / dependencies_internal1 * 3 / 1=3',
      '2Example ratio of Usersfactor * dependencies_outgoing / dependencies_internal1 * 1 / 1=1',
      '3Resultaverage(example_ratio)(3 + 1) / 2=2',
    ]);
  });

  it('gives the reason for a missing value', async () => {
    await open('example_ratio', 'group:shared');
    expect(await screen.findByText('Why there is no value')).toBeVisible();
    expect(screen.getByText(/Division by zero\. It is not the same as 0\./)).toBeVisible();
    expect(steps()[0]).toContain('= No value'.replace(' ', ''));
  });

  it('says that an unknown value does not exist', async () => {
    await open('unknown', 'architecture');
    expect(await screen.findByRole('alert')).toHaveTextContent('This analysis has no such value.');
  });

  it('opens from the dashboard', async () => {
    const { user } = await openApp('/projects/example-complete/analysis');
    await user.click(await screen.findByRole('link', { name: 'Explain Example average' }));
    await screen.findByRole('heading', { level: 1, name: 'Example average' });
  });
});

describe('order of the steps', () => {
  it('ends with the result and contains no plain values', () => {
    for (const root of [example.sumExplanation, example.averageExplanation, example.undefinedExplanation]) {
      const order = calculationOrder(root);
      expect(order.at(-1)).toBe(root);
      expect(order.some((s) => s.source?.type === 'parameter' || s.source?.type === 'measurement')).toBe(false);
    }
  });

  it('lists a value once, also if it is used in several places', () => {
    const twice = { ...example.averageExplanation, children: [example.ratioExplanation, example.ratioExplanation] };
    expect(usedValues(twice)).toHaveLength(3);
    // factor is one parameter, but the measurements belong to two groups
    expect(usedValues(example.averageExplanation)).toHaveLength(5);
  });

  it('shows a formula that is only one value', () => {
    const only = example.sumExplanation.children[0]?.children[0];
    if (!only) throw new Error('missing example');
    expect(calculationOrder(only)).toEqual([only]);
  });
});
