import type { ParsedRow } from "./parseRow.js";

const fields = [
  "air_pres",
  "air_temp",
  "water_temp",
  "wind_dir",
  "wind_speed"
] as const;
type NumericField = (typeof fields)[number];
type NumericIssue = "empty" | "non-numeric" | "out-of-range";
type IssueCounts = Record<NumericIssue, Record<NumericField, number>>;

function emptyIssueCounts(): IssueCounts {
  const emptyCounts = () =>
    Object.fromEntries(fields.map((field) => [field, 0])) as Record<
      NumericField,
      number
    >;
  return {
    empty: emptyCounts(),
    "non-numeric": emptyCounts(),
    "out-of-range": emptyCounts()
  };
}

export class ImportStats {
  rowsRead = 0;
  inserted = 0;
  duplicatesSkipped = 0;
  skippedBadTime = 0;
  firstTimestamp: string | null = null;
  lastTimestamp: string | null = null;
  private readonly issueCounts = emptyIssueCounts();

  record(parsed: ParsedRow): void {
    this.rowsRead++;
    if (!parsed.reading) {
      this.skippedBadTime++;
      return;
    }
    this.firstTimestamp ??= parsed.timestamp;
    this.lastTimestamp = parsed.timestamp;
    for (const [field, issue] of Object.entries(parsed.issues) as [
      NumericField,
      NumericIssue
    ][]) {
      this.issueCounts[issue][field]++;
    }
  }

  report(durationSeconds: string): string {
    const issueSummary = (counts: Record<NumericField, number>) =>
      Object.entries(counts)
        .filter(([, count]) => count > 0)
        .map(([field, count]) => `${field}: ${String(count)}`)
        .join(", ") || "None";
    return [
      `Import finished in ${durationSeconds} s`,
      `  Rows read ............ ${this.rowsRead.toLocaleString()}`,
      `  Inserted ............. ${this.inserted.toLocaleString()}`,
      `  Duplicates skipped ... ${this.duplicatesSkipped.toLocaleString()}`,
      `  Skipped (bad time) .. ${this.skippedBadTime.toLocaleString()}`,
      `  Empty values ......... ${issueSummary(this.issueCounts.empty)}`,
      `  Non-numeric values ... ${issueSummary(this.issueCounts["non-numeric"])}`,
      `  Out-of-range values .. ${issueSummary(this.issueCounts["out-of-range"])}`,
      `  Time range ........... ${this.firstTimestamp ?? "None"} -> ${this.lastTimestamp ?? "None"} (UTC)`
    ].join("\n");
  }
}
