// The parts of the HW1 application that the host needs. Types: legacy-modules.d.ts
// A10 deletes this file, its types, legacy-host.tsx, src/legacy and tests/legacy.
export { matchRoute, hrefFor } from '../legacy/app/router.js';
export { createStore } from '../legacy/app/state.js';
export { initializeRepositories } from '../legacy/data/repositories/index.js';

import * as architectureEditor from '../legacy/features/architecture-editor/index.js';
import * as analysis from '../legacy/features/analysis/index.js';
import * as recommendations from '../legacy/features/recommendations/index.js';
import * as simulation from '../legacy/features/simulation/index.js';

export const FEATURES = { 'architecture-editor': architectureEditor, analysis, recommendations, simulation };
