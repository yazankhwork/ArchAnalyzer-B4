# Data access layer (`src/data/repositories/`)

The data layer follows the Repository Pattern. Screens never read JSON files
or browser storage directly. They receive the repositories through
`ctx.repositories`. Every read returns a copy, so a screen cannot change
stored data by accident. In a later version these methods would call a
server API, and the screens would not need to change.

```text
main.js ──initializeRepositories()──► { storageAvailable, projects, session, demo }
                                         │           │          │
                         fixture-loader.js   storage.js (prefixed keys)
```

## `fixture-loader.js`

- `loadFixtures({ fetchFn, baseUrl, documentUrl })` fetches `projects.json`,
  `architectures.json` and `demo-analysis.json`. URLs are resolved from
  Vite's base URL against the page address, so nested deployments work.
- A missing or malformed file throws `FixtureLoadError(file, message)`. The
  app then shows an error screen with *Try again*.

## `storage.js`

- `createStorage(backend)` returns `{ available, readJSON, writeJSON, remove }`.
- Only keys that start with `archanalyzer-b4:` are accepted. `clear()` is
  never called, so other applications' data is never touched.
- `readJSON` returns `null` for missing or invalid JSON. `writeJSON` returns
  `false` when storage is full or blocked.
- When storage is unavailable, an in-memory backend is used and the layout
  shows a notice.

## `project-repository.js`

| Method | Purpose |
| --- | --- |
| `list()`, `get(id)` | Projects (copies) |
| `getArchitecture(projectId, 'planned' \| 'implemented')` | One model, or `null` |
| `nameExists(name, exceptId?)` | Case-insensitive uniqueness check |
| `create({ name, description, kind, fileCount, sampleScore })` | `design`: empty planned model, draft. `import`: copy of the sample planned model, draft. `upload`: copy of the sample implemented model, analyzed, sample score. Only the file count is kept |
| `update(id, { name, description })` | Rename |
| `remove(id)` | Delete a project and its own models |
| `savePlanned(projectId, architecture)` | Save the editor's model. The implemented model is read-only |
| `setAnalysis(projectId, { status, score })` | Used by *Save & Analyze* |
| `reset()` | Remove the saved key and return to the fixtures |
| `persisted` | Whether the last save reached storage |

Saved data is used only if it has `version: 1` and a valid shape. Otherwise
the fixtures are used.

## `session-repository.js`

| Method | Purpose |
| --- | --- |
| `getCurrent()` | `{ name, email }` or `null` |
| `signIn({ email, remember })` | Demonstration sign-in. The password is never passed in or stored |
| `register({ fullName, email })` | Stores name and email, then signs in |
| `signOut()` | Removes the session key only |

This is not authentication. Any well-formed email is accepted.

## `demo-analysis-repository.js`

| Method | Purpose |
| --- | --- |
| `forArchitecture(architecture)` | Copy of the predefined dataset if `architecture.demoKey` matches, otherwise `null`. Screens then show the "analysis engine" message |
| `sampleScore(key)` | Baseline score used for upload projects |
