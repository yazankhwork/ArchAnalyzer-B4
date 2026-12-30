import ts from 'typescript';

export interface SyntaxTree {
  root: ts.SourceFile;
  /** Finds the declaration that a name refers to. Knows only this one file. */
  checker: ts.TypeChecker;
  isJavaScript: boolean;
  /** Every name that is declared somewhere in the file. A quick answer before asking the checker. */
  declaredNames: Set<string>;
  usesCreateRequire: boolean;
  /** Lines of the syntax errors. */
  errorLines: number[];
}

/** The extension in lower case. A declaration file such as `a.d.ts` gives `.d.ts`. */
export function extensionOf(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  return /\.d\.[mc]?ts$/.exec(name)?.[0] ?? /.(\.[^.]+)$/.exec(name)?.[1] ?? '';
}

export function languageOf(extension: string): 'javascript' | 'typescript' | 'unknown' {
  if (/^(\.d)?\.[mc]?ts$|^\.tsx$/.test(extension)) return 'typescript';
  return /^\.([mc]?js|jsx)$/.test(extension) ? 'javascript' : 'unknown';
}

const OPTIONS: ts.CompilerOptions = {
  // Look at nothing but this file: no imports, no standard library, no installed types.
  noResolve: true,
  noLib: true,
  types: [],
  allowJs: true,
  jsx: ts.JsxEmit.Preserve,
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
};

/** Builds the syntax tree in memory. Reads nothing from the disk and never runs the text. */
export function createSyntaxTree(text: string, extension: string): SyntaxTree {
  const fileName = `/file${extension}`; // the real path is not needed here
  const root = ts.createSourceFile(fileName, text, ts.ScriptTarget.ESNext, true);
  const program = ts.createProgram({
    rootNames: [fileName],
    options: OPTIONS,
    host: {
      getSourceFile: (name) => (name === fileName ? root : undefined),
      fileExists: (name) => name === fileName,
      readFile: () => undefined,
      writeFile: () => {},
      getDefaultLibFileName: () => '/lib.d.ts',
      getCurrentDirectory: () => '/',
      getCanonicalFileName: (name) => name,
      useCaseSensitiveFileNames: () => true,
      getNewLine: () => '\n',
    },
  });
  const errorLines = program
    .getSyntacticDiagnostics(root)
    // 8000 to 8999: TypeScript syntax in a JavaScript file. The tree is complete anyway.
    .filter((d) => d.code < 8000 || d.code > 8999)
    .map((d) => lineAt(root, d.start));
  return { root, checker: program.getTypeChecker(), isJavaScript: languageOf(extension) === 'javascript', declaredNames: declaredNamesOf(root), usesCreateRequire: text.includes('createRequire'), errorLines };
}

/** The first line is 1. */
export function lineAt(root: ts.SourceFile, position: number): number {
  return root.getLineAndCharacterOfPosition(position).line + 1;
}

export function lineOf(node: ts.Node): number {
  const root = node.getSourceFile();
  return lineAt(root, node.getStart(root));
}

function declaredNamesOf(root: ts.SourceFile): Set<string> {
  const names = new Set<string>();
  const open: ts.Node[] = [root]; // a list instead of recursion, because generated code can be nested deeply
  for (let node = open.pop(); node; node = open.pop()) {
    if (
      (ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node) || ts.isFunctionLike(node) || ts.isClassLike(node) || ts.isEnumDeclaration(node) ||
        ts.isModuleDeclaration(node) || ts.isImportClause(node) || ts.isImportSpecifier(node) || ts.isNamespaceImport(node) || ts.isImportEqualsDeclaration(node)) &&
      node.name && ts.isIdentifier(node.name)
    ) names.add(node.name.text);
    ts.forEachChild(node, (child) => void open.push(child));
  }
  return names;
}

/** True if the file itself declares this name, so it is not the one of the module system or the browser. */
export function isDeclaredInFile(name: ts.Identifier, { checker, declaredNames }: SyntaxTree): boolean {
  if (!declaredNames.has(name.text)) return false;
  // For `exports.a = 1` the checker answers with the property `a`, so parameters are searched here.
  for (let node: ts.Node = name; node.parent; node = node.parent)
    if (ts.isFunctionLike(node) && node.parameters.some((p) => ts.isIdentifier(p.name) && p.name.text === name.text)) return true;
  return (checker.getSymbolAtLocation(name)?.declarations ?? []).some((d) => {
    if (ts.isVariableDeclaration(d)) return (ts.getCombinedModifierFlags(d) & ts.ModifierFlags.Ambient) === 0; // declare const require
    return ts.isParameter(d) || ts.isBindingElement(d) || (ts.isFunctionDeclaration(d) && d.body !== undefined) ||
      ts.isClassDeclaration(d) || ts.isImportClause(d) || ts.isImportSpecifier(d) || ts.isNamespaceImport(d) || ts.isImportEqualsDeclaration(d);
  });
}

/** The `require` of the module system, or a variable with the result of `createRequire()`. */
export function isRequire(name: ts.Identifier, tree: SyntaxTree): boolean {
  if (tree.usesCreateRequire && tree.declaredNames.has(name.text) && tree.checker.getSymbolAtLocation(name)?.declarations?.some(isCreatedRequire)) return true;
  return name.text === 'require' && !isDeclaredInFile(name, tree);
}

function isCreatedRequire(node: ts.Node): boolean {
  if (!ts.isVariableDeclaration(node) || !node.initializer || !ts.isCallExpression(node.initializer)) return false;
  const called = node.initializer.expression;
  return (ts.isPropertyAccessExpression(called) ? called.name : called).getText() === 'createRequire';
}

/** True if an identifier here can never refer to a variable or an import, for example `b` in `a.b`. */
export function isOnlyAName(node: ts.Identifier): boolean {
  const { parent } = node;
  if (ts.isPropertyAccessExpression(parent) || ts.isMetaProperty(parent) || ts.isJsxAttribute(parent) || ts.isPropertyAssignment(parent) ||
    ts.isMethodDeclaration(parent) || ts.isPropertyDeclaration(parent) || ts.isPropertySignature(parent) || ts.isMethodSignature(parent) ||
    ts.isAccessor(parent) || ts.isEnumMember(parent)) return parent.name === node;
  if (ts.isQualifiedName(parent)) return parent.right === node;
  if (ts.isImportSpecifier(parent)) return parent.propertyName === node;
  if (ts.isExportSpecifier(parent)) return parent.propertyName !== undefined && parent.name === node;
  if (ts.isBindingElement(parent)) return parent.propertyName === node;
  return ts.isLabeledStatement(parent) || ts.isBreakOrContinueStatement(parent) || ts.isJsxNamespacedName(parent);
}
