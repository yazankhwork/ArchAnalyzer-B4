# ArchAnalyzer analysis engine

`packages/contracts` holds the shared types and synthetic examples, `packages/engine` the engine. Run in the project folder:

- `npm run typecheck` checks the types of both packages.
- `npm test` runs the tests of the application, the contracts and the engine.

All examples and formulas are synthetic. Never add research definitions to this repository.

## State

| Task | State |
|---|---|
| Y1 Contracts | Finished, P1 to P10 wait for the agreement in F1 |
| Y2 Source parsing | Finished, `packages/engine/src/parsing` |
| Y3 Import resolution | Finished, `packages/engine/src/resolution` |
| Y4 Project settings | Finished, `packages/engine/src/resolution`. P11 waits for the agreement in F1 |
| Y5 Classification | Finished, `packages/engine/src/classification`. P12 is on the list for F1 |
| Y6 Dependency graph | `build-architecture.ts`, `coverage.ts`, `graph.ts`, waits for review. P13 waits for the agreement in F1 |
| Y7 and later | Not started. `Engine.measure` does not exist yet |

## How an import gets its target

`resolveImports(input, files)` uses only the list of files, the texts in `settingsFiles` and the facts of the parser. It never reads a disk or a network and never runs a setting. Every import gets exactly one target:

| Target | Meaning |
|---|---|
| `internal` | One file of the project is the clear target. `via` names the rule: `relative`, `alias`, `base-url`, `workspace` or `package-imports` |
| `external` | A package that a `package.json` declares, or a web address. Without any `package.json`, every usual package name |
| `built-in` | A module of Node.js |
| `unresolved`, `missing` | The complete list has no such file and nothing similar |
| `unresolved`, `excluded` | The file exists but was skipped |
| `unresolved`, `unverified` | Everything else, for example several matching files. When in doubt, always this |

Settings that are read:

| File | Parts |
|---|---|
| `tsconfig.json`, `jsconfig.json` | `paths`, `baseUrl`, `extends`, `references`, `outDir` with `rootDir` |
| `package.json` | `name`, `version`, all dependencies, `workspaces`, `main`, `module`, `browser`, `types`, `exports`, `imports` |

The nearest settings file of the importing file counts. `include`, `exclude` and the settings of other tools, for example `vite.config.js` or `pnpm-workspace.yaml`, are not read.

## How a file gets its tier

`classify(files, imports)` uses only the kept facts and the targets of the imports. It suggests, and it can be wrong. It never judges an architecture.

| Signal | Weight | What it looks at |
|---|---|---|
| `imports` | 30 % | Known packages and modules of Node.js |
| `structure` | 30 % | JSX, use of the page, of storage or of the network, tests, types, functions |
| `directory` | 15 % | Folder names. If the own folder has no known name: the other files in it |
| `dependencies` | 15 % | Which files it uses, and which files use it |
| `filename` | 10 % | Words in the file name |

The weights are in `settings.ts`. They are experimental and not scientifically validated.

1. Every observation speaks for one of nine roles with a strength from 0 to 1. A signal shares out at most its own weight.
2. Each role belongs to one tier: **Interface** (view, endpoint, entry), **Logic** (service, model), **Data** (data-access), **Support** (utility, configuration, test).
3. The tier with the highest sum wins. There is no minimum score and no "unclassified".
4. Equal scores: the clear files in the nearest folder decide, then the next folder, then the order Logic, Interface, Data, Support.

A **group** is the first folder with a meaning. Its tier is the tier of most of its files. It is **shared** if its name says so or if more than three quarters of the other groups use it. A **data source** or **external system** is recognised by its installed package. `confidence` is the score of the winner from 0 to 1, not a probability.

The signal `dependencies` never asks whether a dependency is allowed. But tiers partly come from dependencies, so a later measurement that compares tiers with dependencies is not fully independent of them.

**Proposed addition P12, for F1:** the engine never writes `value: null` in a `Classification` any more. The type stays, so stored results stay readable. Only the comment changes, and the example `group:shared` and the measurement `undecided_classifications` can go.

## The dependency graph

`sourceEngine.analyseSource(input)` (entry `@archanalyzer/engine/source`, server only) runs Y2 to Y6 and returns the architecture. `createGraph(architecture)` (entry `@archanalyzer/engine`, browser and server) connects its components.

- Every file in `SourceInput.files` is one component, also without dependencies or if it cannot be parsed. Its ID comes from its path. Skipped files are no components. They appear in the coverage and the limitations.
- An edge goes from the importing to the imported component. Several imports of one file are one edge with several pieces of evidence.
- Unused, type-only and side-effect imports are edges too. `graph.importsOf(edge)` gives the details, so that each formula decides what it counts.
- Every import is either evidence of an edge between files or an entry in `otherImports` (**proposed addition P13**): `external`, `built-in`, `missing`, `excluded` or `unverified`. An uncertain import is never an edge.
- A known database or service is a component without a path. An import of its package is an edge to it, unless the whole statement is `import type`.
- A correction changes only groups, tiers, kinds and shared marks. Then `createGraph` is called again. The function that applies corrections belongs to Package C (C4). Every file has its own tier, so correcting only the tier of a group does not change its files. This is an open question for F1.
- **Support** is a tier of the classification. A formula that compares architectural layers must say which tiers it uses and must not include Support automatically.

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
- other rules for resolving imports. They need the lists of skipped and withheld files and the settings files. None of them is stored in the architecture
