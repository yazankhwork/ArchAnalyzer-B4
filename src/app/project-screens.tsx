import type { ReactNode } from 'react';
import { AnalysisPage, HistoryPage } from '../features/analysis/index.ts';

export interface ProjectScreen {
  /** Last part of the address: /projects/:projectId/<key> */
  key: string;
  label: string;
  /** What the screen will do. Shown while `element` is missing. */
  purpose: string;
  /**
   * The screen. `null`: not built yet.
   * For a screen with its own sub-pages, use <Routes> inside of it.
   */
  element: ReactNode | null;
}

/**
 * The tabs of an open project, in this order.
 *
 * Packages C and D: build your screen in features/<name>, export it from its
 * index.ts and put it here as `element`. Navigation, access rules, the page
 * layout and loading the project are then already done.
 */
export const PROJECT_SCREENS: readonly ProjectScreen[] = [
  // Package D: D1, D3, D11, D12
  { key: 'source', label: 'Source code', purpose: 'Here you will upload a ZIP archive or choose a public GitHub repository.', element: null },
  // Package C: C1, C9 to C15
  { key: 'graph', label: 'Graph', purpose: 'Here you will explore the components and their dependencies, and correct wrong groups.', element: null },
  { key: 'analysis', label: 'Analysis', purpose: 'Results of the formulas.', element: <AnalysisPage /> },
  // Package D: D9
  { key: 'findings', label: 'Findings', purpose: 'Here you will see findings with their evidence and a question for each of them.', element: null },
  // Package D: D4 to D7, D10
  { key: 'formulas', label: 'Formulas', purpose: 'Here you will read, change, restore and compare formulas.', element: null },
  { key: 'history', label: 'History', purpose: 'Earlier analyses.', element: <HistoryPage /> },
];
