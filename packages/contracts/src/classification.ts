/** A group ID, a tier ID, a component kind, or the shared mark. */
export type ClassificationValue = string | boolean;

export type ClassificationField = 'groupId' | 'tierId' | 'kind' | 'isShared';

/** One observation that speaks for one value. Different signals may speak for different values. */
export interface ClassificationSignal {
  /** Name of the signal, for example `folder-name`. The list of signals is decided in Y5. */
  signal: string;
  /** Readable reason for the user. */
  description: string;
  supports: ClassificationValue;
  /** Influence of this signal in this decision. The scale is decided in Y5. */
  weight: number;
}

/**
 * The original decision of the engine and its evidence. It stays unchanged when a person
 * corrects the value. The current value is always in the component or group itself.
 */
export interface Classification {
  target: 'component' | 'group';
  targetId: string;
  field: ClassificationField;
  /**
   * `null`: undecided. Screens then show "undecided", unless a person has corrected the value
   * (origin `corrected`). The component or group itself needs a fallback: `kind` is `module`, `isShared` is `false` for a group and `null` for a component,
   * `tierId` is `null`, and `groupId` names a group for components without a clear group.
   */
  value: ClassificationValue | null;
  /** From 0 to 1, or `null` if it was not calculated. It is not a probability. */
  confidence: number | null;
  signals: ClassificationSignal[];
}
