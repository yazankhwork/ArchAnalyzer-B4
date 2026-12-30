import type { ImportFact, ImportForm, ImportedSymbol } from '@archanalyzer/contracts';
import ts from 'typescript';
import { isRequire, lineOf, type SyntaxTree } from './syntax-tree.ts';

/** `declaration` is the name in this file. References to it are searched later. */
export interface FoundSymbol {
  fact: ImportedSymbol;
  declaration: ts.Identifier | null;
}
export interface FoundImport {
  position: number;
  fact: Omit<ImportFact, 'symbols'>;
  symbols: FoundSymbol[];
}

/** Returns the import that starts at exactly this node, or `null`. Resolves nothing. */
export function findImport(node: ts.Node, tree: SyntaxTree): FoundImport | null {
  if (ts.isImportDeclaration(node)) return fromImportClause(node.importClause, node.moduleSpecifier, false);
  if (ts.isJSDocImportTag(node)) return fromImportClause(node.importClause, node.moduleSpecifier, true);
  if (ts.isExportDeclaration(node) && node.moduleSpecifier) return fromReExport(node, node.moduleSpecifier);
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
    const { isTypeOnly, name } = node;
    return found(node.moduleReference.expression, 'require', isTypeOnly, [bound('*', name, isTypeOnly)]);
  }
  if (ts.isImportTypeNode(node)) {
    const name = ts.isLiteralTypeNode(node.argument) ? node.argument.literal : node.argument;
    let first = node.qualifier;
    while (first && ts.isQualifiedName(first)) first = first.left;
    return found(name, 'type-import', true, [passedOn(first?.text ?? '*', name, 'type', true)]);
  }
  if (ts.isCallExpression(node)) {
    if (node.expression.kind === ts.SyntaxKind.ImportKeyword) return fromCall(node, 'dynamic-import');
    if (ts.isIdentifier(node.expression) && isRequire(node.expression, tree))
      return fromCall(node, 'require');
  }
  return null;
}

function fromImportClause(clause: ts.ImportClause | undefined, specifier: ts.Expression, inComment: boolean): FoundImport {
  if (!clause) return found(specifier, 'side-effect-import', false, []);
  const typeOnly = inComment || clause.phaseModifier === ts.SyntaxKind.TypeKeyword;
  const symbols: FoundSymbol[] = [];
  if (clause.name) symbols.push(bound('default', clause.name, typeOnly));
  if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) symbols.push(bound('*', clause.namedBindings.name, typeOnly));
  else if (clause.namedBindings)
    for (const item of clause.namedBindings.elements)
      symbols.push(bound((item.propertyName ?? item.name).text, item.name, typeOnly || item.isTypeOnly));
  const form = typeOnly ? 'type-import' : symbols.length === 0 ? 'side-effect-import' : 'import'; // import {} from './a'
  return found(specifier, form, typeOnly, symbols);
}

function fromReExport(node: ts.ExportDeclaration, specifier: ts.Expression): FoundImport {
  const clause = node.exportClause;
  const symbols =
    clause && ts.isNamedExports(clause)
      ? clause.elements.map((item) => passedOn((item.propertyName ?? item.name).text, item, 'export', node.isTypeOnly || item.isTypeOnly))
      : [passedOn('*', clause ?? node, 'export', node.isTypeOnly)];
  return found(specifier, 're-export', node.isTypeOnly, symbols);
}

/** `require('./a')` or `import('./a')`. The names are known if the result goes directly into a variable. */
function fromCall(call: ts.CallExpression, form: ImportForm): FoundImport {
  let value: ts.Node = call;
  while (ts.isAwaitExpression(value.parent) || ts.isParenthesizedExpression(value.parent)) value = value.parent;
  const { parent } = value;
  const waits = form === 'require' || value !== call; // without `await`, the variable holds a promise
  let symbols: FoundSymbol[] | null = ts.isExpressionStatement(parent) ? [] : null;
  if (ts.isVariableDeclaration(parent) && parent.initializer === value && waits) symbols = fromVariable(parent.name);
  return found(call.arguments[0] ?? call, form, false, symbols ?? [], symbols !== null);
}

function fromVariable(name: ts.BindingName): FoundSymbol[] | null {
  if (ts.isIdentifier(name)) return [bound('*', name, false)];
  if (ts.isArrayBindingPattern(name)) return null;
  const symbols: FoundSymbol[] = [];
  for (const item of name.elements) {
    const imported = item.propertyName ?? item.name;
    const simple = !item.dotDotDotToken && ts.isIdentifier(item.name) && (ts.isIdentifier(imported) || ts.isStringLiteral(imported));
    if (!simple) return null; // nested pattern, rest or calculated name
    symbols.push(bound(imported.text, item.name, false));
  }
  return symbols;
}

function found(name: ts.Node, form: ImportForm, typeOnly: boolean, symbols: FoundSymbol[], symbolsKnown = true): FoundImport {
  const specifier = ts.isStringLiteralLike(name) ? withoutSecrets(name.text) : null;
  return { position: name.getStart(), fact: { line: lineOf(name), specifier, form, typeOnly, symbolsKnown }, symbols };
}

function bound(imported: string, declaration: ts.Identifier, typeOnly: boolean): FoundSymbol {
  return { fact: { imported, local: declaration.text, typeOnly, usage: 'not-referenced', uncertainty: null, references: [] }, declaration };
}

/** A name that gets no local name, because it is exported or used at the same place. */
function passedOn(imported: string, place: ts.Node, kind: 'type' | 'export', typeOnly: boolean): FoundSymbol {
  return { fact: { imported, local: null, typeOnly, usage: 'referenced', uncertainty: null, references: [{ line: lineOf(place), kind }] }, declaration: null };
}

/**
 * Keeps only what names the file. A user, password, query or fragment can contain a key, and a
 * `data:` URL contains source text. `raw-loader!./a` has two parts that are treated separately.
 */
function withoutSecrets(text: string): string {
  return text.split('!').map((part) => {
    const name = part.trim();
    if (/^(data|blob|javascript):/i.test(name)) return name.slice(0, name.indexOf(':') + 1);
    const start = /^(?:[a-z][a-z0-9+.-]*:)?[\\/]{2,}|^(?:https?|wss?|ftp):[\\/]*/i.exec(name)?.[0];
    if (start === undefined) return withoutQuery(name);
    const rest = name.slice(start.length);
    const host = /^[^\\/]*/.exec(rest)?.[0] ?? '';
    // A normal host has at most a port after ":". Otherwise it is a user, even if the password contains "/".
    const end = host.includes('@') ? host.lastIndexOf('@') : /:(?!\d*$)/.test(host) ? rest.lastIndexOf('@') : -1;
    return start + rest.slice(end + 1).replace(/[?#].*$/s, '');
  }).join('!');
}

/** Keeps `#internal/a` and `./c#/a`, where "#" belongs to the name. */
function withoutQuery(name: string): string {
  const path = name.replace(/\?.*$/s, '');
  const fragment = path.indexOf('#', Math.max(1, path.lastIndexOf('/')));
  return fragment === -1 ? path : path.slice(0, fragment);
}
