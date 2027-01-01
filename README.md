# ArchAnalyzer-B4

Software Architecture Analysis and Visualization Platform. Advanced Web Development, Braude College, Team B4.

ArchAnalyzer reads existing source code, finds the components and their
dependencies, calculates measurements with formulas that users can see and
change, and explains every value.

| Folder | Content | Package |
| --- | --- | --- |
| `src`, `tests`, `public` | React application | A, with screens of C and D |
| `apps/api` | Server and database, see its own README | B |
| `packages/engine` | Calculations, see its own README | Yazan |
| `packages/contracts` | Shared types and hand-written examples | all |

## Start

Node.js 22.22 or later. Run `npm install` once, then:

| Command | Purpose |
| --- | --- |
| `npm run dev:examples` | Everything with example data. **No server needed** |
| `npm run dev:mixed` | Real accounts and projects, example analyses. Needs the server |
| `npm run dev` | Everything from the server |
| `npm test` | All tests, except those of the server |
| `npm run typecheck` | Check the types |
| `npm run build` | Build into `dist/` |

The application always opens at `http://localhost:5173`, because the server
accepts requests only from there. It expects the server at
`http://localhost:4000`. Set `VITE_API_URL` for another address. While example
data is used, every page says so.

## Status of the frontend (Package A)

| Task | State |
| --- | --- |
| A1 to A6 | Built, and tested with the server of `feat/b3-projects` |
| A7, A8, A11 | Built and tested with the examples of `packages/contracts`. Real data needs B5 |
| A9 | Later. Not started |
| A10 | Not possible yet: needs C9, C11, D9 and D11 |

Sign-in and projects need `feat/b3-projects`, which is not part of this branch.

The HW1 screens without a replacement are under `#/old` and live in
`src/legacy`. For A10, delete `src/legacy`, `tests/legacy`, `public/data` and
`src/app/legacy-*`, and remove their route from `src/app/app.tsx`, the link from
`src/app/layouts.tsx` and the rules about them from `tests/react`.

## Structure of the frontend

```text
src/
  main.tsx             Start
  app/                 Routes, access rules, layouts, tabs of a project
  services/            Connection to the server, and stand-ins with example data
  shared/components/   Buttons, fields, dialogs, tables, loading and error states
  shared/hooks/        Session, theme, messages, project, loading data, forms
  features/<name>/     Screens: auth, projects, analysis, explanation
  styles/main.css      Colours of both modes
```

A feature uses only its own folder, `shared` and the types of `services`.
`tests/react/source-rules.test.ts` checks this.

### For packages C and D: add a screen

1. Build it in `src/features/<name>` and export it from `index.ts`.
2. Put it into `src/app/project-screens.tsx` as `element`.

The tab, the access rules and the project are then already there:

```tsx
import { ErrorState, LoadingState, PageHeader } from '../../shared/components/index.ts';
import { useProject } from '../../shared/hooks/project.ts';
import { useServices } from '../../shared/hooks/services.tsx';
import { useResource } from '../../shared/hooks/use-resource.ts';

export function GraphPage() {
  const project = useProject();
  const { analyses } = useServices();
  const list = useResource(`graph:${project.id}`, (signal) => analyses.list(project.id, signal));
  return (
    <>
      <PageHeader title="Graph" />
      {list.status === 'loading' && <LoadingState />}
      {list.status === 'error' && <ErrorState title="The graph could not be loaded" error={list.error} onRetry={list.reload} />}
    </>
  );
}
```

- **Components:** run `npm run dev` and open `#/components` to see all of them.
- **Forms:** `useForm` keeps the values, shows errors and prevents sending twice.
- **Messages:** `useMessages().show('Saved.')`.
- **Links:** use the functions in `src/shared/paths.ts`.
- **New server calls:** add the function to `services/types.ts`, `services/http-services.ts` and the stand-in.
- **Colours:** use only the tokens of `styles/main.css`, such as `bg-panel` and `text-muted`.

## Proposed analysis API (for B5)

The shared standards name two of these addresses but not their answers. The
frontend is written against this proposal. Package B must confirm or change it.
The types are in `src/services/types.ts`.

| Request | Answer |
| --- | --- |
| `GET /api/projects/:id/analyses` | `{ analyses: AnalysisSummary[] }`, newest first |
| `POST /api/projects/:id/analyses` | `{ analysis: AnalysisSummary }`. Calculates again with the saved architecture |
| `GET /api/projects/:id/analyses/:analysisId` | `{ analysis: AnalysisRun }` |
| `GET /api/projects/:id/analyses/:analysisId/explanation?formulaKey=&scopeId=` | `{ explanation: Step }` |

- `AnalysisRun` contains the formula versions and the architecture of that time, so that an old analysis stays readable.
- The server decides `outdated`.
- Errors use the format of the other addresses: `{ error, details? }`.
