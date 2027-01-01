import type { Step, StepSource } from '@archanalyzer/contracts';

export interface UsedValue {
  step: Step;
  source: Extract<StepSource, { type: 'measurement' | 'parameter' }>;
  /** The formula that the value belongs to. Two formulas can have a parameter with the same name. */
  owner: { key: string; versionId: string } | null;
}

/** The values that the calculation starts from: each measurement and each parameter once. */
export function usedValues(root: Step): UsedValue[] {
  const found = new Map<string, UsedValue>();
  const visit = (step: Step, owner: UsedValue['owner']) => {
    const { source } = step;
    if (source?.type === 'measurement') found.set(`m ${source.id} ${source.scopeId}`, { step, source, owner });
    else if (source?.type === 'parameter') found.set(`p ${owner?.versionId} ${source.name}`, { step, source, owner });
    const next = source?.type === 'formula' ? { key: source.key, versionId: source.versionId } : owner;
    step.children.forEach((child) => visit(child, next));
  };
  visit(root, null);
  return [...found.values()];
}

/** The steps in the order in which a person calculates them: inner steps first, the result last. */
export function calculationOrder(root: Step): Step[] {
  const isValue = (step: Step) => step.source?.type === 'measurement' || step.source?.type === 'parameter';
  const order: Step[] = [];
  const visit = (step: Step) => {
    step.children.forEach(visit);
    if (!isValue(step) || step === root) order.push(step);
  };
  visit(root);
  return order;
}
