/**
 * Read-only access to the predefined demonstration results (scores, per-group
 * values, findings, improvements and comparison examples).
 *
 * Results are only returned for an architecture that still carries its
 * demonstration key. When the user changes the structure of a model in the
 * editor, the key is removed and no results are shown for it, so sample
 * values are never presented as if they were calculated for the user's model.
 */
export function createDemoAnalysisRepository(datasets) {
  const copy = (value) => (value ? structuredClone(value) : null);

  return {
    /** @returns {object | null} the dataset for this architecture, or null if none applies */
    forArchitecture(architecture) {
      const key = architecture?.demoKey;
      return key && datasets[key] ? copy(datasets[key]) : null;
    },

    /** The sample score used for projects created from uploaded files. */
    sampleScore(demoKey) {
      return datasets[demoKey]?.baseline?.score ?? null;
    },
  };
}
