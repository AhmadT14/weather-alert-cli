import type { Reading } from "../types.js";

export class ReadingWindow {
  private readonly rows: Reading[] = [];
  private firstAvailable = 0;

  constructor(private readonly lookbackMs: number) {}

  get latest(): Reading | null {
    return this.rows[this.rows.length - 1] ?? null;
  }

  hasGapBefore(reading: Reading, maximumGapMs: number): boolean {
    const latest = this.latest;
    return (
      latest !== null &&
      reading.record_time.getTime() - latest.record_time.getTime() >
        maximumGapMs
    );
  }

  forEachPrevious(
    reading: Reading,
    durationMs: number,
    visit: (row: Reading) => void
  ): void {
    const currentTime = reading.record_time.getTime();
    const cutoff = currentTime - durationMs;
    for (let index = this.firstAvailable; index < this.rows.length; index++) {
      const row = this.rows[index];
      if (!row) continue;
      const rowTime = row.record_time.getTime();
      if (rowTime < cutoff) break;
      if (rowTime >= currentTime) break;
      visit(row);
    }
  }

  push(reading: Reading): void {
    this.rows.push(reading);
    const cutoff = reading.record_time.getTime() - this.lookbackMs;
    while (this.firstAvailable < this.rows.length) {
      const row = this.rows[this.firstAvailable];
      if (!row || row.record_time.getTime() >= cutoff) break;
      this.firstAvailable++;
    }
    if (
      this.firstAvailable > 1024 &&
      this.firstAvailable * 2 > this.rows.length
    ) {
      this.rows.splice(0, this.firstAvailable);
      this.firstAvailable = 0;
    }
  }

  clear(): void {
    this.rows.length = 0;
    this.firstAvailable = 0;
  }
}
