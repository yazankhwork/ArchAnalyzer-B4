# Functional mapping (HW1 prototype)

This mapping follows the Lecture 3 sequence: Use Cases → Functional Analysis
→ Client/Server Separation → Logical Packages → Individual Components. It
records what the HW1 prototype implements, as input for the Use Case section
of the team report.

The Status column uses three values:

- **Functional:** works in the browser.
- **Simulated:** shows predefined demonstration data.
- **Deferred:** needs a future server or analysis engine.

| User goal | Client functions | Package / components | Status | Future server responsibility |
| --- | --- | --- | --- | --- |
| Register / sign in | Validate the form; start a demonstration session; *Remember me*; sign out; route guards | `features/auth`, `session-repository.js`, `validation.js`, `app/main.js` | Functional UI, simulated authentication | Real accounts, password hashing, tokens |
| See my projects | List; search; filter by status; sort; summary statistics | `features/projects` (`project-list.js`, `dashboard-view.js`) | Functional | Per-user project storage |
| Create a project | Upload (select files and count them), Import (sample diagram), Design (empty model); name validation | `project-dialogs.js`, `project-repository.js` | Functional creation, simulated extraction | Source upload, parsing, diagram import |
| Rename / delete a project | Rename dialog; delete confirmation | `project-dialogs.js`, `project-repository.js` | Functional | Durable storage |
| Edit the planned architecture | Add, edit and remove groups, components and dependencies; move a component; undo/redo; drafts; save | `features/architecture-editor` (`editor-model.js`, `editor-view.js`) | Functional | Store models on the server |
| Analyse an architecture | Show score, cohesion, coupling, group evaluation and tables; switch between planned and implemented; highlight modes; select elements | `features/analysis`, `demo-analysis-repository.js`, `shared/components/graph.js` | Simulated (Online Store only). Other models show the engine message | Dependency extraction, metric calculation |
| Compare planned vs implemented | Match status; labelled mismatch example (CartValidator.js) | `features/analysis`, `features/simulation` | Simulated | Real model comparison |
| Review findings | Improvement Center: search, filter, sort, potential score. Finding Explorer: evidence, graph, approaches, impact | `features/recommendations` | Simulated content, functional navigation and filters | Weakness detection, recommendation generation |
| Simulate an improvement | Apply or undo the relocation on a temporary copy; 74 → 88; finding outcomes; three comparison modes; reset | `features/simulation` (`simulation-model.js`) | Functional copy and move, simulated results | Re-analysis of the proposed model |

## Use Case notes for the report

- **Additions:**
  - Remember me.
  - Forgot password (shows a prototype notice).
  - Reset demo data.
  - Discard editor changes.
  - Mismatch example toggle.
- **Simulated:**
  - Upload extracts nothing. It counts the selected files and reuses the
    sample implemented model, labelled as sample results.
  - Import reuses the sample planned model.
- **Deferred:**
  - All analysis for user-created or edited models. The app shows:
    *"Architecture evaluation will be available when the analysis engine is
    implemented."*
