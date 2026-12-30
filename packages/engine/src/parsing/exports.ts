import type { ExportFact } from '@archanalyzer/contracts';
import ts from 'typescript';
import { findImport } from './imports.ts';
import { isDeclaredInFile, isOnlyAName, lineOf, type SyntaxTree } from './syntax-tree.ts';

type Kind = ExportFact['kind'];

/** Returns the exports that are written at exactly this node. */
export function findExports(node: ts.Node, tree: SyntaxTree): ExportFact[] {
  const { checker } = tree;
  if (ts.isExportDeclaration(node)) return fromExportDeclaration(node, tree);
  if (ts.isExportAssignment(node))
    return belongsToModule(node) ? [fact(node.isExportEquals ? 'module.exports' : 'default', nameOf(node.expression), kindOfValue(node.expression, checker), node)] : [];
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) return fromCommonJs(node, tree);
  if (!ts.canHaveModifiers(node)) return [];

  const modifiers = ts.getModifiers(node) ?? [];
  if (!modifiers.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) || !belongsToModule(node)) return [];
  if (ts.isVariableStatement(node))
    return node.declarationList.declarations.flatMap((d) => names(d.name).map((n) => fact(n.text, n.text, n === d.name ? kindOfDeclaration(d) : 'value', n)));
  const original = ts.getNameOfDeclaration(node as ts.Declaration)?.getText() || null; // empty after a syntax error
  const name = modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword) ? 'default' : original;
  return name === null ? [] : [fact(name, original, kindOfDeclaration(node), node)];
}

/** Not an `export` inside of a namespace. */
function belongsToModule(node: ts.Node): boolean {
  return ts.isSourceFile(node.parent);
}

function fromExportDeclaration(node: ts.ExportDeclaration, tree: SyntaxTree): ExportFact[] {
  if (!belongsToModule(node)) return [];
  const { checker } = tree;
  const from = findImport(node, tree)?.fact.specifier ?? null;
  const clause = node.exportClause;
  if (!clause) return [fact('*', '*', node.isTypeOnly ? 'type' : 'unknown', node, from)];
  if (ts.isNamespaceExport(clause)) return [fact(clause.name.text, '*', node.isTypeOnly ? 'type' : 'namespace', clause, from)];
  return clause.elements.map((item) => {
    const declaration = node.moduleSpecifier ? undefined : checker.getExportSpecifierLocalTargetSymbol(item)?.declarations?.[0];
    const kind = node.isTypeOnly || item.isTypeOnly ? 'type' : kindOfDeclaration(declaration);
    return fact(item.name.text, (item.propertyName ?? item.name).text, kind, item, from);
  });
}

/** `module.exports = x`, `module.exports.a = x` and `exports.a = x`. */
function fromCommonJs(node: ts.BinaryExpression, tree: SyntaxTree): ExportFact[] {
  const { checker } = tree;
  const target = node.left;
  if (!ts.isPropertyAccessExpression(target)) return [];
  let value = node.right; // exports.a = exports.b = value
  while (ts.isBinaryExpression(value) && value.operatorToken.kind === ts.SyntaxKind.EqualsToken) value = value.right;
  if (ts.isVoidExpression(value)) return []; // compilers write `exports.a = void 0` before the real value
  const isName = (e: ts.Expression, text: string) => ts.isIdentifier(e) && e.text === text && !isDeclaredInFile(e, tree);
  const isModuleExports = (e: ts.Expression) => ts.isPropertyAccessExpression(e) && e.name.text === 'exports' && isName(e.expression, 'module');
  if (isModuleExports(target)) return [fact('module.exports', nameOf(value), kindOfValue(value, checker), node)];
  if (isModuleExports(target.expression) || isName(target.expression, 'exports')) return [fact(target.name.text, nameOf(value), kindOfValue(value, checker), node)];
  return [];
}

/** True for `module.exports = x`, `exports[name]`, `f(exports)` or an AMD `define(...)`: the file may export names that are not visible. */
export function hidesExports(name: ts.Identifier, tree: SyntaxTree): boolean {
  if (name.text === 'define') return ts.isCallExpression(name.parent) && name.parent.expression === name && !isDeclaredInFile(name, tree);
  if (name.text !== 'exports' && name.text !== 'module') return false;
  let place: ts.Node = name;
  if (name.text === 'module') {
    if (ts.isPropertyAccessExpression(name.parent) && name.parent.name.text !== 'exports') return false; // module.hot
    if (ts.isPropertyAccessExpression(name.parent)) place = name.parent;
  }
  const { parent } = place;
  if (ts.isBinaryExpression(parent) && name === place && parent.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken) return false; // require.main === module
  if (isOnlyAName(name) || (ts.isPropertyAccessExpression(parent) && parent.expression === place)) return false;
  return !isDeclaredInFile(name, tree);
}

function names(name: ts.BindingName): ts.Identifier[] {
  if (ts.isIdentifier(name)) return [name];
  return name.elements.flatMap((item) => (ts.isOmittedExpression(item) ? [] : names(item.name)));
}

function kindOfDeclaration(node: ts.Node | undefined): Kind {
  if (!node) return 'unknown';
  if (ts.isFunctionDeclaration(node)) return 'function';
  if (ts.isClassDeclaration(node)) return 'class';
  if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return 'type';
  if (ts.isEnumDeclaration(node)) return 'enum';
  if (ts.isModuleDeclaration(node)) return 'namespace';
  if (ts.isVariableDeclaration(node)) return node.initializer ? kindOfLiteral(node.initializer) : 'value';
  return ts.isBindingElement(node) ? 'value' : 'unknown';
}

function kindOfValue(node: ts.Expression, checker: ts.TypeChecker): Kind {
  return ts.isIdentifier(node) ? kindOfDeclaration(checker.getSymbolAtLocation(node)?.declarations?.[0]) : kindOfLiteral(node);
}

function kindOfLiteral(node: ts.Expression): Kind {
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return 'function';
  return ts.isClassExpression(node) ? 'class' : 'value';
}

function nameOf(value: ts.Expression): string | null {
  return ts.isIdentifier(value) ? value.text : null;
}

function fact(name: string, original: string | null, kind: Kind, place: ts.Node, from: string | null = null): ExportFact {
  return { name, original, kind, line: lineOf(place), from };
}
