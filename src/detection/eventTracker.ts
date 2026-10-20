import { AlertSchema, type Alert, type Severity } from "../types.js";
import type { AlertCode } from "../types.js";

export type AlertCandidate = {
  code: AlertCode;
  severity: Severity;
  time: Date;
  peak: Alert["peak"];
  peakMode: "min" | "max";
  description: string;
  peakLabel: string;
  unit: string;
};

export type AlertSignals = Partial<
  Record<AlertCode, AlertCandidate | null | undefined>
>;

type ActiveEvent = {
  event: Alert;
  peakMode: AlertCandidate["peakMode"];
  description: string;
  peakLabel: string;
  unit: string;
};

function formatDuration(startTime: Date, endTime: Date): string {
  const totalMinutes = Math.floor(
    (endTime.getTime() - startTime.getTime()) / 60_000
  );
  return `${String(Math.floor(totalMinutes / 60))} h ${String(totalMinutes % 60)} min`;
}

export class EventTracker {
  private active: ActiveEvent | null = null;

  constructor(private readonly code: AlertCode) {}

  update(signal: AlertCandidate | null | undefined): Alert | null {
    if (signal === undefined) return null;
    if (signal === null) return this.close();
    if (signal.code !== this.code) {
      throw new Error(`Tracker for ${this.code} received ${signal.code}.`);
    }
    if (this.active) this.extend(this.active, signal);
    else this.start(signal);
    return null;
  }

  close(): Alert | null {
    const active = this.active;
    this.active = null;
    return active ? AlertSchema.parse(active.event) : null;
  }

  private start(candidate: AlertCandidate): void {
    const event: Alert = {
      code: candidate.code,
      severity: candidate.severity,
      startTime: candidate.time,
      endTime: candidate.time,
      readingsCount: 1,
      peak: candidate.peak,
      message: ""
    };
    const active: ActiveEvent = {
      event,
      peakMode: candidate.peakMode,
      description: candidate.description,
      peakLabel: candidate.peakLabel,
      unit: candidate.unit
    };
    this.active = active;
    this.updateMessage(active);
  }

  private extend(active: ActiveEvent, candidate: AlertCandidate): void {
    active.event.endTime = candidate.time;
    active.event.readingsCount++;
    active.description = candidate.description;
    active.peakLabel = candidate.peakLabel;
    active.unit = candidate.unit;

    const isMoreExtreme =
      candidate.peakMode === "min"
        ? candidate.peak.value < active.event.peak.value
        : candidate.peak.value > active.event.peak.value;
    if (isMoreExtreme) active.event.peak = candidate.peak;

    this.updateMessage(active);
  }

  private updateMessage(active: ActiveEvent): void {
    const { event } = active;
    event.message =
      `${active.description} for ${formatDuration(event.startTime, event.endTime)}, ` +
      `${active.peakLabel} ${event.peak.value.toFixed(1)} ${active.unit}`;
  }
}
