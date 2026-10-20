import { MongoBulkWriteError, type Collection } from "mongodb";
import type { Reading } from "../types.js";
import { ImportStats } from "./importStats.js";

export class BatchWriter {
  private readonly buffer: Reading[] = [];

  constructor(
    private readonly collection: Collection<Reading>,
    private readonly stats: ImportStats,
    private readonly batchSize = 1000
  ) {}

  async add(reading: Reading): Promise<void> {
    this.buffer.push(reading);
    if (this.buffer.length >= this.batchSize) await this.flush();
  }

  async flush(): Promise<void> {
    if (this.buffer.length === 0) return;
    const rows = this.buffer.splice(0, this.buffer.length);
    try {
      const result = await this.collection.bulkWrite(
        rows.map((row) => ({ insertOne: { document: row } })),
        { ordered: false }
      );
      this.stats.inserted += result.insertedCount;
    } catch (error: unknown) {
      if (!(error instanceof MongoBulkWriteError)) throw error;
      const rawErrors: unknown = error.writeErrors;
      const writeErrorCodes = getWriteErrorCodes(rawErrors);
      const duplicates = writeErrorCodes.filter((code) => code === 11000);
      const others = writeErrorCodes.filter((code) => code !== 11000);
      this.stats.inserted += error.result.insertedCount;
      this.stats.duplicatesSkipped += duplicates.length;
      if (error.code === 11000 && writeErrorCodes.length === 0)
        this.stats.duplicatesSkipped++;
      if (others.length > 0 || error.err) throw error;
    }
  }
}

function getWriteErrorCodes(errors: unknown): number[] {
  const items: unknown[] = Array.isArray(errors) ? errors : [errors];
  return items.flatMap((item) => {
    if (
      typeof item !== "object" ||
      item === null ||
      !("code" in item) ||
      typeof item.code !== "number"
    ) {
      return [];
    }
    return [item.code];
  });
}
