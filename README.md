# ArchAnalyzer-B4
Software Architecture Analysis and Visualization Platform – Advanced Web Development, Braude College, Team B4.

## Status: HW1 frontend prototype

ArchAnalyzer B4 is a client-side prototype. It runs entirely in the browser
and has no backend. It shows how a user would:

- sign in and manage architecture projects;
- design or edit a planned architecture (logical components, individual
  components and directed dependencies);
- view an analysis of a planned or implemented architecture;
- review findings and improvement approaches in the Architecture Improvement
  Center and the Finding Explorer;
- simulate a proposed change and compare architectures side by side.

The interface has a light mode (the default) and a dark mode. The *Dark mode*
/ *Light mode* button is in the header and under the sign-in and registration
forms. Switching keeps unsaved work on the page, and the choice is remembered
in this browser. The operating system's preference is not used.

**Analysis results are predefined demonstration data.** The prototype does not
read or parse source code, does not extract dependencies and does not compute
scores. Results are shown only for the sample Online Store architecture. For
a model the user creates or edits, the app shows: *"Architecture evaluation
will be available when the analysis engine is implemented."*

## Technology stack

| Area | Choice |
| --- | --- |
| Language | Vanilla JavaScript (ES Modules) |
| Build tool / dev server | [Vite](https://vite.dev/) 8.4.2 |
| Styling | [Tailwind CSS](https://tailwindcss.com/) 4.3.5 via `@tailwindcss/vite` 4.3.5 |
| Routing | Custom hash router (`#/...`) with guards |
| State | Minimal centralized store (`getState`, `setState`, `subscribe`) |
| Diagrams | SVG built with DOM APIs (no chart library) |
| Tests | Node.js built-in test runner (`node:test`, `node:assert/strict`) |

There is no UI framework, TypeScript, test framework or runtime dependency.

## Requirements and running

- Node.js `^20.19.0` or `>=22.12.0` (required by Vite 8)
- npm (bundled with Node.js)

```bash
git clone https://github.com/yazankhwork/ArchAnalyzer-B4.git
cd ArchAnalyzer-B4
npm install
npm run dev        # http://localhost:5173
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Build the production bundle into `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm test` | Run the automated tests in `tests/` |

The build uses a relative base path and hash routing, so `dist/` works from
any folder, including a nested path, without server configuration.

## Demo walkthrough

1. **Register** (name, email, password of 8+ characters) or **sign in** with
   any well-formed email and any password. This is a demonstration session:
   the password is checked only for format and is never stored.
2. **Projects:** open *Online Store* (sample project, score 74). Search,
   filter and sort the list. Create a project with *Upload Source Code*,
   *Import Architecture* or *Design Architecture*. Rename or delete a project
   from *More*.
3. **Editor:** select elements, add groups, components and dependencies, move
   a component, then try undo/redo, *Save* and *Save & Analyze*. Any edit
   removes the sample results, and undo restores them.
4. **Analysis:** switch between Planned and Implemented, change the highlight
   mode, click components and dependencies, and toggle *Show mismatch
   example*.
5. **Recommendations:** filter and sort findings F001–F003, then open one in
   the Finding Explorer. Choose an approach and select *Open What-if
   simulation*.
6. **Proposed Architecture:** the score changes from 74 to 88 (+14) when
   CartValidator.js is relocated. Switch between the three comparison modes.
   *Reset simulation* restores the original state.
7. *Reset demo data* (bottom of Projects) restores the sample projects.

## Screens and routes

| Route | Screen |
| --- | --- |
| `#/login`, `#/register` | Login and Register (signed-out users only) |
| `#/projects` | Project Dashboard (default route) |
| `#/projects/:id/editor` | Architecture Editor |
| `#/projects/:id/analysis?model=planned\|implemented` | Architecture Analysis |
| `#/projects/:id/recommendations` | Architecture Improvement Center |
| `#/projects/:id/recommendations/:findingId` | Finding Explorer (inside the Improvement Center) |
| `#/projects/:id/simulation?mode=…` | Architecture Comparison & Simulation (*Proposed Architecture* tab) |

Project routes require a signed-in session and an existing project. Unknown
addresses show *Page not found*, and unknown projects show *Project not
found*.

## Project structure

```text
index.html                     SPA entry point; applies a saved dark mode early
vite.config.js                 Vite + Tailwind, relative base path
public/data/                   Demonstration JSON (copied into dist/data/)
  projects.json                Four sample projects
  architectures.json           Online Store planned + implemented, Library System planned
  demo-analysis.json           Predefined analysis, findings F001–F003, relocation result
src/
  app/                         Application core
    main.js                    Boot, guards, route → feature mounting
    router.js                  Hash router: parsing, matching, guards
    state.js                   Centralized store
    layout.js                  Auth and app layouts, navigation, messages
  data/repositories/           Data access layer
    fixture-loader.js          Only module that fetches the JSON files
    storage.js                 Prefixed LocalStorage/SessionStorage wrapper
    project-repository.js      Projects and their architectures (persisted)
    session-repository.js      Demonstration session (name and email only)
    demo-analysis-repository.js  Predefined results, keyed by demoKey
    theme-repository.js        Light or dark mode (persisted)
    index.js                   initializeRepositories()
  features/                    One package per feature; index.js = controller
    auth/                      Login, Register
    projects/                  Dashboard, create/rename/delete dialogs
    architecture-editor/       Editor model (pure), view, controller
    analysis/                  Analysis view and controller
    recommendations/           Improvement Center and Finding Explorer
    simulation/                Proposed model, comparison modes
  shared/
    components/                Safe DOM helpers (dom.js), UI primitives, dialogs, menu,
                               SVG graph + layout
    utils/                     Pure functions without DOM: validation, architecture
                               helpers, save-result messages
  styles/main.css              Tailwind import, light and dark design tokens
tests/                         node:test suites (*.test.js)
```

Architecture documentation and diagrams are kept outside this repository.

### Dependency rules

Checked by `tests/import-rules.test.js` and `tests/shared-boundaries.test.js`:

- The application core reaches features only through their `index.js`.
- Features do not import each other or the data layer. Repositories reach
  features through `ctx.repositories`.
- `shared/utils` does not import `shared/components`, and shared code never
  imports features.
- `shared/utils` uses no DOM, and the pure modules (editor model, simulation
  model, finding filters, project list, graph layout) never reach the DOM
  helpers, not even indirectly.
- The data layer does not import the app, features or UI components.
- There are no circular imports.

## Data and persistence

- The JSON fixtures are loaded once at startup, relative to the page's base
  path.
- **LocalStorage keys:** `archanalyzer-b4:projects` holds projects and saved
  planned models. `archanalyzer-b4:demo-account` holds the registered name
  and email. `archanalyzer-b4:session` holds the session (in LocalStorage
  with *Remember me*, otherwise in SessionStorage). `archanalyzer-b4:theme`
  holds the light or dark mode; signing out and *Reset demo data* keep it. At
  startup, `archanalyzer-b4:probe` is written and removed at once to test
  whether storage works. No other key is touched, and `clear()` is never
  called.
- **Never stored:** passwords, hashes, tokens, uploaded file contents. For a
  simulated upload, only the number of selected files is kept.
- If storage is unavailable, changes stay in memory and a notice is shown. If
  a later save fails (for example, storage is full), the app says that the
  change was not saved and the editor shows *Not saved in this browser*.
  The light or dark mode is the exception: if it cannot be saved, no message
  is shown and the choice lasts until the page is closed.
  Invalid saved data is ignored and the fixtures are used.

## Testing

```bash
npm test
```

The app tests cover the router and guards, store, layout model, DOM helpers,
fixture integrity and canonical values, storage, repositories, validation,
the editor model (including undo/redo), feature logic (filters, simulation,
graph layout), failed saves, the dashboard and editor controllers on a
simulated DOM, light and dark mode (including color contrast), and import
rules. `npm test` does not render the app in a real browser.

## Known prototype limitations

- No backend, database or real authentication. Accounts exist only in this
  browser.
- No source code analysis. Uploads only count the selected files, and an
  upload project shows the sample implemented model, clearly labelled as
  sample results.
- Scores, cohesion, coupling, findings and the relocation result are
  predefined values for the Online Store sample.
- The real architecture analysis engine (dependency extraction and metric
  calculation) is deferred to future development.
- A project that was analyzed and then edited keeps its earlier score on the
  dashboard. Whether an edit should clear the score is an open product
  decision.
- The editor uses forms and selects. Components cannot be dragged.
- Data lives only in the browser's storage.
