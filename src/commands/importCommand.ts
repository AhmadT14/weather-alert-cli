import { createReadStream } from "node:fs";
import { parse } from "csv-parse";
import { BatchWriter } from "../import/batchWriter.js";
import { ImportStats } from "../import/importStats.js";
import { parseRow } from "../import/parseRow.js";
import { closeDatabaseConnection, connectToDatabase } from "../db.js";
import { Collections } from "../collections.js";

const BATCH_SIZE = 1000;

async function importCsvFile(
  filePath: string,
  writer: BatchWriter,
  stats: ImportStats
): Promise<void> {
  const parser = createReadStream(filePath).pipe(
    parse({ columns: true, delimiter: ",", skip_empty_lines: true })
  );
  for await (const rawRow of parser) {
    const parsed = parseRow(rawRow);
    stats.record(parsed);
    if (parsed.reading) await writer.add(parsed.reading);
  }
  await writer.flush();
}

function reportMemoryUsage(before: NodeJS.MemoryUsage): void {
  const after = process.memoryUsage();
  console.log(`heap used before: ${String(before.heapUsed)}`);
  console.log(`rss used before: ${String(before.rss)}`);
  console.log(`heap used after: ${String(after.heapUsed)}`);
  console.log(`rss used after: ${String(after.rss)}`);
  console.log(`heap difference: ${String(after.heapUsed - before.heapUsed)}`);
  console.log(`rss difference: ${String(after.rss - before.rss)}`);
}

export async function runImport(filePath: string): Promise<void> {
  const memoryBefore = process.memoryUsage();
  const startTime = performance.now();
  const stats = new ImportStats();
  const db = await connectToDatabase();
  const writer = new BatchWriter(
    db.collection(Collections.readings),
    stats,
    BATCH_SIZE
  );

  try {
    await importCsvFile(filePath, writer, stats);
    const duration = ((performance.now() - startTime) / 1000).toFixed(1);
    console.log(`\n${stats.report(duration)}\n`);
  } finally {
    await closeDatabaseConnection();
    reportMemoryUsage(memoryBefore);
  }
}
