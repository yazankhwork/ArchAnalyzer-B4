# ArchAnalyzer analysis engine

`packages/contracts` holds the shared types and synthetic examples, `packages/engine` the engine. Run in the project folder:

- `npm run typecheck` checks the types of both packages.
- `npm test` runs the tests of the application, the contracts and the engine.

All examples and formulas are synthetic. Never add research definitions to this repository.

## State

| Task | State |
|---|---|
| Y1 Contracts | Finished, P1 to P10 wait for the agreement in F1 |
| Y2 Source parsing | `packages/engine/src/parsing`, waits for review |
| Y3 Import resolution | `packages/engine/src/resolution`, waits for review |
| Y4 and later | Not started. `SourceEngine.analyseSource` does not exist yet |

## How an import gets its target

`resolveImports(input, files)` uses only the list of files and the facts of the parser. Every import gets exactly one target:

| Target | Meaning |
|---|---|
| `internal` | One file of the project is the clear target |
| `external` | An installed package or a web address. Preliminary until Y4 reads the project settings: an alias such as `@env/x` can look like a package |
| `built-in` | A module of Node.js |
| `unresolved`, `missing` | The complete list has no such file and nothing similar |
| `unresolved`, `excluded` | The file exists but was skipped |
| `unresolved`, `unverified` | Everything else, for example several matching files. When in doubt, always this |

## What is kept after the source text is deleted

`SourceFileFacts` in `packages/contracts/src/source-facts.ts` describes everything. These changes need **no** new import:

- every change of a formula, weight, limit or finding text
- new measurements from the kept facts: line counts, imports by form, type-only imports, used and unused symbols, exports, functions, classes, types
- other rules for grouping or tiers, as long as they use only the kept facts

These changes **need a new import** of the source code:

- the source code itself has changed
- a fact that is not kept: complexity, function length, parameters, calls between functions, class members, inheritance, comments, text values, addresses in `fetch`, decorators
- which members of a whole-module import (`import * as x`) are used
- a corrected or extended parser. `factsVersion` shows with which rules the facts were created
- a file type or import form that is not supported yet, for example `.vue`, AMD `define([...])`, `import.meta.glob`, `declare module './a'`
- files that were skipped, withheld or `failed`
- other rules for resolving imports. They need the lists of skipped and withheld files, and from Y4 on also project settings such as path aliases. Neither is stored in the architecture
