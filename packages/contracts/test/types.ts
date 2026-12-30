// Checked by `npm run typecheck`. A broken contract is a compile error in this file.
import type * as C from '@archanalyzer/contracts';
import type * as Plan from './plan-2.3.ts';

type Assert<T extends true> = T;
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/** Every agreed field exists with exactly the agreed type, also in nested lists and objects. */
type Keeps<New, Agreed> = Same<New, Agreed> extends true
  ? true
  : [Agreed] extends [(infer AgreedItem)[]]
    ? [New] extends [(infer NewItem)[]] ? Keeps<NewItem, AgreedItem> : false
    : [Agreed] extends [object]
      ? [New] extends [object]
        ? false extends { [K in keyof Agreed]: K extends keyof New ? Keeps<New[K], Agreed[K]> : false }[keyof Agreed] ? false : true
        : false
      : false;

// Every agreed field still exists with the agreed type. Additional fields are allowed.
export type KeepsPlan = [
  Assert<Keeps<C.SourceInput, Plan.SourceInput>>,
  Assert<Same<C.UnresolvedImport, Plan.UnresolvedImport>>,
  Assert<Same<C.Coverage, Plan.Coverage>>,
  Assert<Same<C.FormulaError, Plan.FormulaError>>,
  Assert<Same<C.Outcome, Plan.Outcome>>,
  Assert<Same<C.Scope, Plan.Scope>>,
  Assert<Same<C.Direction, Plan.Formula['direction']>>,
  Assert<Same<C.Origin, Plan.Origin>>,
  Assert<Same<C.ComponentKind, Plan.Architecture['components'][number]['kind']>>,
  Assert<Keeps<C.Architecture, Plan.Architecture>>,
  Assert<Keeps<C.SourceAnalysis, Plan.SourceAnalysis>>,
  Assert<Keeps<C.Formula, Plan.Formula>>,
  Assert<Keeps<C.Configuration, Plan.Configuration>>,
  Assert<Keeps<C.Result, Plan.Result>>,
  Assert<Keeps<C.Finding, Plan.Finding>>,
  Assert<Keeps<C.Analysis, Plan.Analysis>>,
  Assert<Keeps<Omit<C.Step, 'children'>, Omit<Plan.Step, 'children'>>>,
  Assert<Same<C.Step['children'], C.Step[]>>,
];

// The agreed functions with their parameters and results.
type Returns<F, Agreed> = F extends (...a: never[]) => infer R ? Keeps<R, Agreed> : false;
export type KeepsFunctions = [
  Assert<Same<Parameters<C.SourceEngine['analyseSource']>, [input: C.SourceInput]>>,
  Assert<Returns<C.SourceEngine['analyseSource'], Plan.SourceAnalysis>>,
  Assert<Same<Parameters<C.Engine['measurementCatalogue']>, []>>,
  Assert<Returns<C.Engine['measurementCatalogue'], { id: string; label: string; description: string; scope: Plan.Scope }[]>>,
  Assert<Same<Parameters<C.Engine['measure']>, [architecture: C.Architecture]>>,
  Assert<Same<ReturnType<C.Engine['measure']>, C.MeasurementSet>>,
  Assert<Same<Parameters<C.Engine['readMeasurements']>, [measurements: C.MeasurementSet]>>,
  Assert<Returns<C.Engine['readMeasurements'], { id: string; scopeId: string; outcome: Plan.Outcome }[]>>,
  Assert<Same<Parameters<C.Engine['validate']>, [configuration: C.Configuration]>>,
  Assert<Returns<C.Engine['validate'], Plan.FormulaError[]>>,
  Assert<Same<Parameters<C.Engine['analyse']>, [measurements: C.MeasurementSet, configuration: C.Configuration]>>,
  Assert<Returns<C.Engine['analyse'], Plan.Analysis>>,
  Assert<Same<Parameters<C.Engine['explain']>, [measurements: C.MeasurementSet, configuration: C.Configuration, formulaKey: string, scopeId: string]>>,
  Assert<Same<ReturnType<C.Engine['explain']>, C.Step>>,
  Assert<Same<Parameters<C.Engine['compareResults']>, [before: C.Analysis, after: C.Analysis]>>,
  Assert<Same<ReturnType<C.Engine['compareResults']>, C.ResultChange[]>>,
];

// Only values that JSON can represent: no optional field, undefined, function, date or map.
type IsJson<T> = T extends string | number | boolean | null
  ? true
  : T extends (infer Item)[]
    ? IsJson<Item>
    : T extends undefined | bigint | symbol | Date | ((...a: never[]) => unknown) | ReadonlyMap<unknown, unknown> | ReadonlySet<unknown>
      ? false
      : T extends object
        ? { [K in keyof T]-?: undefined extends T[K] ? false : IsJson<T[K]> }[keyof T]
        : false;
// `Step` and `MeasurementSet.data` contain themselves, so that one field is left out here.
export type IsJsonCompatible = [
  Assert<IsJson<C.SourceInput>>,
  Assert<IsJson<C.SourceAnalysis>>,
  Assert<IsJson<C.SourceFileFacts>>,
  Assert<IsJson<C.MeasurementDefinition>>,
  Assert<IsJson<C.Measurement>>,
  Assert<IsJson<Omit<C.MeasurementSet, 'data'>>>,
  Assert<IsJson<C.Configuration>>,
  Assert<IsJson<C.Analysis>>,
  Assert<IsJson<Omit<C.Step, 'children'>>>,
  Assert<IsJson<C.ResultChange>>,
  Assert<IsJson<C.FindingChange>>,
];

// The checks above must be able to fail.
export type ChecksCanFail = [
  // @ts-expect-error optional field
  Assert<IsJson<{ a?: string }>>,
  // @ts-expect-error date
  Assert<IsJson<{ a: { b: Date }[] }>>,
  // @ts-expect-error function
  Assert<IsJson<{ ok: true; run: () => void }>>,
  // @ts-expect-error missing field
  Assert<Keeps<Omit<C.Result, 'label'>, Plan.Result>>,
  // @ts-expect-error lost value in a nested list
  Assert<Keeps<Omit<C.Formula, 'parameters'> & { parameters: { name: string; kind: 'weight' | 'threshold'; value: number }[] }, Plan.Formula>>,
  // @ts-expect-error null is no longer allowed
  Assert<Keeps<Omit<C.Configuration, 'headline'> & { headline: string }, Plan.Configuration>>,
  // @ts-expect-error lost alternative
  Assert<Keeps<Omit<C.Finding, 'value'> & { value: boolean }, Plan.Finding>>,
  // @ts-expect-error wrong result
  Assert<Returns<C.Engine['validate'], Plan.Analysis>>,
];
