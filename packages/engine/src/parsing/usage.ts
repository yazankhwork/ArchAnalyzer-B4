import type { ImportedSymbol, SymbolReference } from '@archanalyzer/contracts';
import ts from 'typescript';
import type { FoundSymbol } from './imports.ts';
import { isOnlyAName, lineOf } from './syntax-tree.ts';

/** A name somewhere in the file. `inType`: at a place that exists only for type checking. */
export interface UsedName {
  node: ts.Identifier;
  inType: boolean;
}

export interface UsageContext {
  hasErrors: boolean;
  hasDynamicCode: boolean;
  /** Names that JSX may use without writing them. Empty if the file has no JSX. */
  jsxNames: Set<string>;
}

/**
 * Finds the uses of every imported name. It compares declarations and not texts, so a
 * parameter or property with the same name is not a use of the import.
 */
export function addUsage(imported: FoundSymbol[], used: UsedName[], checker: ts.TypeChecker, context: UsageContext): void {
  const symbols = new Set<ts.Symbol>();
  const byName = new Map<string, Candidates>();
  for (const item of imported) {
    const { fact, declaration } = item;
    const symbol = declaration && checker.getSymbolAtLocation(declaration);
    if (!symbol) continue;
    symbols.add(symbol);
    const same: Candidates = byName.get(declaration.text) ?? { all: [], byScope: new Map() };
    byName.set(declaration.text, same);
    same.all.push(item);
    const scope = scopeOf(declaration);
    const inScope = same.byScope.get(scope);
    if (inScope) inScope.push(item);
    else same.byScope.set(scope, [item]);
    if (isExportedVariable(declaration)) fact.references.push({ line: lineOf(declaration), kind: 'export' });
  }
  const declarations = new Set<ts.Node>(imported.flatMap((s) => s.declaration ?? []));
  for (const { node, inType } of used) {
    const candidates = byName.get(node.text);
    if (!candidates || declarations.has(node) || isOnlyAName(node)) continue;
    const symbol = symbolOf(node, checker);
    if (!symbol || !symbols.has(symbol)) continue;
    const kind = isExported(node) ? 'export' : inType ? 'type' : 'value';
    for (const { fact } of nearest(candidates, node)) fact.references.push({ line: lineOf(node), kind });
  }
  for (const { fact, declaration } of imported) {
    if (!declaration) continue;
    fact.references = distinct(fact.references);
    fact.uncertainty = fact.references.length > 0 ? null : uncertaintyOf(declaration.text, context);
    fact.usage = fact.references.length > 0 ? 'referenced' : fact.uncertainty ? 'undetermined' : 'not-referenced';
  }
}

/** All imports with the same local name. */
interface Candidates {
  all: FoundSymbol[];
  byScope: Map<ts.Node, FoundSymbol[]>;
}

/**
 * The checker says that a name means an import. But in JavaScript it can answer with another `require`
 * variable of the same name. Therefore the use belongs to the innermost block with such a variable. If two are equally near,
 * as with `var` in `try` and `catch`, it counts for both, so that no used import looks unused.
 */
function nearest({ all, byScope }: Candidates, use: ts.Node): FoundSymbol[] {
  if (all.length === 1) return all;
  for (let node: ts.Node = use; node; node = node.parent) {
    const here = byScope.get(node);
    if (here) return here;
  }
  return all;
}

function scopeOf(declaration: ts.Node): ts.Node {
  let node = declaration.parent;
  while (ts.isBindingElement(node) || ts.isObjectBindingPattern(node)) node = node.parent;
  const isVar = ts.isVariableDeclaration(node) && (ts.getCombinedNodeFlags(node) & ts.NodeFlags.BlockScoped) === 0;
  const isScope = (n: ts.Node) => ts.isSourceFile(n) || ts.isFunctionLike(n) || ts.isModuleBlock(n) || (!isVar && (ts.isBlock(n) || ts.isCaseBlock(n) || ts.isIterationStatement(n, false)));
  while (!isScope(node)) node = node.parent;
  return node;
}

function uncertaintyOf(name: string, context: UsageContext): ImportedSymbol['uncertainty'] {
  if (context.hasErrors) return 'syntax-errors';
  if (context.hasDynamicCode) return 'dynamic-code';
  return context.jsxNames.has(name) ? 'jsx-runtime' : null;
}

function symbolOf(node: ts.Identifier, checker: ts.TypeChecker): ts.Symbol | undefined {
  const { parent } = node;
  if (ts.isShorthandPropertyAssignment(parent) && parent.name === node) return checker.getShorthandAssignmentValueSymbol(parent);
  if (ts.isExportSpecifier(parent)) return parent.parent.parent.moduleSpecifier ? undefined : checker.getExportSpecifierLocalTargetSymbol(parent);
  return checker.getSymbolAtLocation(node);
}

function isExported(node: ts.Identifier): boolean {
  return ts.isExportSpecifier(node.parent) || (ts.isExportAssignment(node.parent) && node.parent.expression === node);
}

/** `export const a = require('./a')` */
function isExportedVariable(name: ts.Identifier): boolean {
  let node: ts.Node = name.parent;
  while (ts.isBindingElement(node) || ts.isObjectBindingPattern(node)) node = node.parent;
  return (ts.isVariableDeclaration(node) || ts.isImportEqualsDeclaration(node)) && (ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Export) !== 0;
}

function distinct(references: SymbolReference[]): SymbolReference[] {
  const unique = new Map(references.map((r) => [`${r.line} ${r.kind}`, r]));
  return [...unique.values()].sort((a, b) => a.line - b.line || (a.kind < b.kind ? -1 : 1));
}
