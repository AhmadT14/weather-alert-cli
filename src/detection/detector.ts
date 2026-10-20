import { EventTracker } from "./eventTracker.js";
import { evaluateRule } from "./ruleFactories.js";
import type { Rule } from "./rules.js";
import { ReadingWindow } from "./readingWindow.js";
import type { AlertEvent, Reading } from "../types.js";

const millisecondsPerHour = 60 * 60 * 1000;
const maximumReadingGapMs = 2 * millisecondsPerHour;

export class AlertDetector {
  private readonly history: ReadingWindow;
  private readonly lookbackMs: number;
  private readonly trackers: EventTracker[];

  constructor(
    private readonly rules: Rule[],
    private readonly fromDate: Date
  ) {
    this.lookbackMs = Math.max(...this.rules.map((rule) => rule.lookbackMs));
    this.history = new ReadingWindow(this.lookbackMs);
    this.trackers = this.rules.map((rule) => new EventTracker(rule.code));
  }

  getLookbackStart(): Date {
    return new Date(this.fromDate.getTime() - this.lookbackMs);
  }

  processReading(reading: Reading): AlertEvent[] {
    const gapExceeded = this.history.hasGapBefore(reading, maximumReadingGapMs);
    if (gapExceeded) {
      this.history.clear();
    }

    const finished: AlertEvent[] = gapExceeded ? this.closeAll() : [];
    if (reading.record_time >= this.fromDate) {
      for (let index = 0; index < this.rules.length; index++) {
        const rule = this.rules[index];
        const tracker = this.trackers[index];
        if (!rule || !tracker) continue;
        const signal = evaluateRule(reading, this.history, rule);
        const event = tracker.update(signal);
        if (event) finished.push(event);
      }
    }

    this.history.push(reading);
    return finished;
  }

  finish(): AlertEvent[] {
    return this.closeAll();
  }

  private closeAll(): AlertEvent[] {
    return this.trackers
      .map((tracker) => tracker.close())
      .filter((event): event is AlertEvent => event !== null);
  }
}
