import type { ReadingWindow } from "./readingWindow.js";
import type { AlertCandidate } from "./eventTracker.js";
import type { AlertCode, Reading } from "../types.js";

export type NumericField = Exclude<keyof Reading, "record_time">;
export type Rule = {
  code: AlertCode;
  severity: AlertCandidate["severity"];
  requires: NumericField[];
  peakField: string;
  lookbackMs: number;
  evaluate: (
    reading: Reading,
    history: ReadingWindow
  ) => AlertCandidate | null | undefined;
};
