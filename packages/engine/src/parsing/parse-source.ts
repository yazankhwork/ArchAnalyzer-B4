import type { SourceFile, SourceFileFacts, SourceInput, StructureFacts } from '@archanalyzer/contracts';
import ts from 'typescript';
import { findExports, hidesExports } from './exports.ts';
import { findImport, type FoundImport } from './imports.ts';
import { createLineCounter } from './lines.ts';
import { createSyntaxTree, extensionOf, languageOf, type SyntaxTree } from './syntax-tree.ts';
import { addUsage, type UsedName } from './usage.ts';

/** For `Architecture.factsVersion`. Increase it when the same source text gives other facts than before. */
export const FACTS_VERSION = '1';

/** Y2: the facts of every file, in the same order. Imports are not resolved to files. */
export function parseSource(input: SourceInput): SourceFileFacts[] {
  return input.files.map(parseSourceFile);
}

/** One file never influences another one, and a file that cannot be read never stops the analysis. */
export function parseSourceFile(file: SourceFile): SourceFileFacts {
  const extension = extensionOf(file.path);
  const language = languageOf(extension);
  const nothing: SourceFileFacts = {
    path: file.path, language, extension, status: 'failed', failure: 'unsupported-language', errorCount: 0, firstErrorLine: null,
    lines: null, imports: [], exports: [], exportsKnown: false, structure: null,
  };
  if (language === 'unknown') return nothing;
  try {
    const tree = createSyntaxTree(file.text, extension);
    const { errorLines } = tree;
    const facts = collectFacts(tree);
    const complete = errorLines.length === 0;
    return {
      ...nothing,
      status: complete ? 'complete' : 'incomplete',
      failure: null,
      errorCount: errorLines.length,
      firstErrorLine: complete ? null : errorLines.reduce((a, b) => Math.min(a, b)),
      ...facts,
      exportsKnown: complete && facts.exportsKnown,
    };
  } catch (error) {
    // The compiler works recursively, so code nested too deeply ends with a RangeError.
    return { ...nothing, failure: error instanceof RangeError ? 'too-complex' : 'parser-error' };
  }
}

/** The numbers for `Component.facts`. Unknown numbers are left out. */
export function componentFacts(file: SourceFileFacts): Record<string, number> {
  const { lines } = file;
  return {
    ...(lines && { lines_total: lines.total, lines_code: lines.code, lines_comment: lines.comment, lines_blank: lines.blank }),
    ...(file.status === 'complete' && { imports_total: file.imports.length }),
    ...(file.exportsKnown && { exports_total: file.exports.length }),
  };
}

/** Walks once through the whole tree. Each question about a node has its own function. */
function collectFacts(tree: SyntaxTree): Pick<SourceFileFacts, 'lines' | 'imports' | 'exports' | 'exportsKnown' | 'structure'> {
  const { root, checker, isJavaScript, errorLines } = tree;
  const lines = createLineCounter(root);
  const imports: FoundImport[] = [];
  const exports: SourceFileFacts['exports'] = [];
  const used: UsedName[] = [];
  const globals = new Set<string>();
  const structure: StructureFacts = { functions: 0, classes: 0, types: 0, hasJsx: false, directives: directivesOf(root), globals: [] };
  let hasDynamicCode = false;
  let exportsKnown = true;

  // A list instead of recursion, because generated code can be nested deeply.
  const open = [{ node: root as ts.Node, inType: false, inComment: false }];
  for (let next = open.pop(); next; next = open.pop()) {
    const { node, inType, inComment } = next;
    if (ts.isIdentifier(node)) {
      // In a comment, only a type is a use. `{@link Name}` is only a mention.
      if (inType || !inComment) used.push({ node, inType });
      if (!inComment && isUndeclaredGlobal(node, tree)) globals.add(node.text);
      if (!inComment && hidesExports(node, tree)) exportsKnown = false;
    }
    const found = findImport(node, tree);
    if (found) imports.push(found);
    if (!inComment) {
      for (const item of findExports(node, tree)) exports.push(item);
      if (ts.isFunctionLike(node) && 'body' in node && node.body) structure.functions++;
      if (ts.isClassLike(node)) structure.classes++;
      if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) structure.types++;
      if (ts.isJsxOpeningLikeElement(node) || ts.isJsxFragment(node)) structure.hasJsx = true;
      if (ts.isWithStatement(node) || (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'eval')) hasDynamicCode = true;
    }
    const children = node.getChildren(root);
    if (children.length === 0 && !inComment) lines.addToken(node);
    for (const child of children.toReversed()) {
      const isComment = inComment || ts.isJSDoc(child);
      // JavaScript writes its types in comments. In TypeScript such a comment has no effect.
      if (isComment && !isJavaScript) continue;
      open.push({ node: child, inType: inType || isTypePlace(child), inComment: isComment });
    }
  }

  addUsage(imports.flatMap((i) => i.symbols), used, checker, {
    hasErrors: errorLines.length > 0,
    hasDynamicCode,
    jsxNames: structure.hasJsx ? jsxNamesOf(root.text) : new Set(),
  });
  structure.globals = [...globals].sort();
  return {
    lines: lines.result(),
    imports: imports
      .sort((a, b) => a.position - b.position)
      .map(({ fact, symbols }) => ({ ...fact, symbols: symbols.map((s) => s.fact) })),
    exports: oneForEachName(exports),
    exportsKnown,
    structure,
  };
}

/** `class A extends B` uses `B` as a value. All other type nodes exist only for type checking. */
function isTypePlace(node: ts.Node): boolean {
  if (!ts.isExpressionWithTypeArguments(node)) return ts.isTypeNode(node);
  const clause = node.parent;
  if (ts.isJSDocAugmentsTag(clause) || ts.isJSDocImplementsTag(clause)) return true;
  return ts.isHeritageClause(clause) && (clause.token === ts.SyntaxKind.ImplementsKeyword || ts.isInterfaceDeclaration(clause.parent));
}

const MODULE_SYSTEM = new Set(['require', 'module', 'exports', 'arguments', 'undefined']);

/** For example `document` in `document.title`, or `fetch` in `fetch(url)`. */
function isUndeclaredGlobal(node: ts.Identifier, { checker, declaredNames }: SyntaxTree): boolean {
  const { parent } = node;
  const isStart = (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent) || ts.isCallExpression(parent) || ts.isNewExpression(parent)) && parent.expression === node;
  if (!isStart || MODULE_SYSTEM.has(node.text)) return false;
  return !declaredNames.has(node.text) || !checker.getSymbolAtLocation(node)?.declarations?.length;
}

function directivesOf(root: ts.SourceFile): string[] {
  const directives: string[] = [];
  for (const statement of root.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) break;
    if (/^use [a-z ]{1,30}$/.test(statement.expression.text)) directives.push(statement.expression.text);
  }
  return directives;
}

/** JSX can need one of these names, or the name from a comment such as `@jsx h`. Which one depends on project settings. */
function jsxNamesOf(text: string): Set<string> {
  return new Set(['React', 'h', 'jsx', 'createElement', 'Fragment', ...[...text.matchAll(/@jsx(?:Frag)?\s+([\w$]+)/g)].map((m) => m[1] ?? '')]);
}

/** Several signatures of a function are one export. A type can have the same name as a value. */
function oneForEachName(exports: SourceFileFacts['exports']): SourceFileFacts['exports'] {
  const seen = new Set<string>();
  return exports.filter(({ name, kind, from }) => {
    const key = JSON.stringify([name, kind === 'type', name === '*' && from]);
    return !seen.has(key) && seen.add(key);
  });
}
