# Data model and demonstration data

Reference for the HW1 prototype's data. All data is demonstration data. It
contains no real users, no real source code and no real analysis results.

The fixtures live in `public/data/` and are copied into `dist/data/` at build
time. `src/data/repositories/fixture-loader.js` loads them once at startup.

## `projects.json`

```json
{ "notice": "...", "projects": [ Project, ... ] }
```

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Also used in routes (`#/projects/:id/...`) |
| `name`, `description` | string | Name: up to 60 characters, unique (case-insensitive). Description: up to 200 characters |
| `status` | `draft` \| `analyzed` | |
| `detail` | `full` \| `summary` | `summary` = dashboard row and score only, with no models |
| `origin` | `demo` \| `design` \| `import` \| `upload` | How the project was created |
| `score` | number \| null | Predefined illustrative score shown on the dashboard |
| `plannedArchitectureId`, `implementedArchitectureId` | string \| null | Point into `architectures.json` or into saved data |
| `fileCount` | number | Created projects only: the number of files selected (0 for design) |
| `updatedAt` | ISO date | Used for sorting |

Sample projects:

| Project | Detail | Status | Score | Models |
| --- | --- | --- | --- | --- |
| Online Store | full | analyzed | 74 | planned + implemented |
| Student Portal | summary | analyzed | 86 | none |
| Booking System | summary | analyzed | 68 | none |
| Library System | full | draft | – | empty planned model |

## `architectures.json`

```json
{ "notice": "...", "architectures": [ Architecture, ... ] }
```

| Field | Type | Notes |
| --- | --- | --- |
| `id`, `projectId` | string | |
| `type` | `planned` \| `implemented` | A proposed model is never stored |
| `demoKey` | string \| null | `"online-store"` links the model to predefined results. Any edit sets it to `null` |
| `notes` | string | |
| `groups` | Group[] | Logical components (LCs) |
| `components` | Component[] | Individual components (RCs) |
| `dependencies` | Dependency[] | Directed: `sourceId` uses `targetId` |

- **Group:** `{ id, name, description, isShared }`. A shared group (for
  example "Shared Library") is drawn on its own row.
- **Component:** `{ id, name, groupId, path, type, description }`.
- **Dependency:** `{ id, sourceId, targetId, evidence }`. `evidence` is `null`
  in planned models. In the implemented model it is
  `{ kind: "import", file, line, statement }`, marked in the UI as
  demonstration evidence.

A dependency is **internal** when both components belong to the same group,
and **external** otherwise.

### Canonical Online Store model (planned = implemented)

| Group | Components |
| --- | --- |
| User Management | Login.js, Register.js, UserService.js, CartValidator.js |
| Purchase Management | Cart.js, History.js, CartService.js |
| Shared Library (shared) | DBConnection.js |

Dependencies: Login→UserService, Register→UserService, Cart→CartService and
History→CartService are internal. UserService→DBConnection,
CartService→DBConnection and CartValidator→CartService are external.

Totals: 3 LCs, 8 RCs, 7 dependencies (4 internal, 3 external).

## `demo-analysis.json`

```json
{ "notice": "...", "datasets": { "online-store": Dataset } }
```

A dataset is used only for a model whose `demoKey` equals the dataset key.

| Field | Contents |
| --- | --- |
| `baseline` | `score` 74, `cohesion` 72, `coupling` 28, `counts`, per-group values (User Management 62, Purchase Management 85, Shared Library 94), external/shared/finding-related element IDs |
| `comparison` | Planned-vs-implemented `status` (`match`), `summary`, and `mismatchExample` (a labelled what-if in which the planned design puts CartValidator.js in Purchase Management) |
| `findings` | F001 *Potentially misplaced component* (CartValidator.js), F002 *Low internal connectivity* (User Management), F003 *Shared dependency observation* (DBConnection.js). Each has explanation, structural evidence, demonstration source evidence, approaches, benefits, limitations, impact and related findings |
| `improvements` | `relocate-cart-validator`: the move, and the `result` (score 88, cohesion 80, coupling 20, 5 internal / 2 external, per-group values 78 / 90 / 94) |
| `findingOutcomes` (per improvement) | F001 resolved, F002 requires reassessment, F003 unchanged |

All numbers are predefined illustrative values, not calculations. The
proposed cohesion (80), coupling (20) and per-group values after relocation
(78, 90) were added for HW1 and are marked as illustrative in the UI.

## Saved data (LocalStorage)

| Key | Contents |
| --- | --- |
| `archanalyzer-b4:projects` | `{ version: 1, projects, architectures }`: the full working copy after the first change |
| `archanalyzer-b4:demo-account` | `{ name, email }` from registration |
| `archanalyzer-b4:session` | `{ name, email }`. In LocalStorage with *Remember me*, otherwise in SessionStorage |

The app never stores passwords, password hashes, tokens, file contents or
file names.
