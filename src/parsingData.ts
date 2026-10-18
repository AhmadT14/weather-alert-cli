import { createReadStream } from "node:fs";
import { parse } from "csv-parse";
import { z } from "zod";
import { connectToDatabase, closeDatabaseConnection } from "./db.js";

function parseRecordTime(rawTime: string): Date {
  const timestampWithoutTimezone = rawTime.match(
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/
  );

  if (timestampWithoutTimezone) {
    return new Date(
      `${timestampWithoutTimezone[1]}T${timestampWithoutTimezone[2]}Z`
    );
  }

  return new Date(rawTime);
}

const CSVSchema = z.object({
  record_time: z.preprocess(
    (value) => (typeof value === "string" ? parseRecordTime(value) : value),
    z.coerce.date()
  ),
  air_pres: z.coerce
    .number()
    .min(850, { message: "INVALID" })
    .max(1090, { message: "INVALID" })
    .nullable(),
  air_temp: z.coerce
    .number()
    .min(-90, { message: "INVALID" })
    .max(60, { message: "INVALID" })
    .nullable(),
  water_temp: z.coerce
    .number()
    .min(-5, { message: "INVALID" })
    .max(40, { message: "INVALID" })
    .nullable(),
  wind_dir: z.coerce
    .number()
    .min(0, { message: "INVALID" })
    .max(360, { message: "INVALID" })
    .nullable(),
  wind_speed: z.preprocess(
    (value) => {
      if (value === null || value === "") return value;
      const speedInMetersPerSecond = Number(value);
      return Number.isFinite(speedInMetersPerSecond)
        ? speedInMetersPerSecond * 3.6
        : value;
    },
    z.coerce
      .number()
      .min(0, { message: "INVALID" })
      .max(400, { message: "INVALID" })
      .nullable()
  )
});

export type Schema = z.infer<typeof CSVSchema>;

const BATCH_SIZE = 1000;
const memory = process.memoryUsage();

async function runImport(filePath: string) {
  console.log(`heap used before: ${memory.heapUsed}`);
  console.log(`rss used before: ${memory.rss}`);
  const startTime = performance.now();
  let rowsRead = 0;
  let inserted = 0;
  let duplicatesSkipped = 0;
  const invalidCounts: Record<string, number> = {
    air_pres: 0,
    air_temp: 0,
    water_temp: 0,
    wind_dir: 0,
    wind_speed: 0
  };
  let firstTimestamp: string | null = null;
  let lastTimestamp: string | null = null;
  const batchBuffer: Schema[] = [];

  const db = await connectToDatabase();
  const collection = db.collection("data");

  async function flushBatch() {
    if (batchBuffer.length === 0) return;

    const rows = batchBuffer.splice(0, batchBuffer.length);
    try {
      const result = await collection.bulkWrite(
        rows.map((row) => ({ insertOne: { document: row } })),
        { ordered: false }
      );
      inserted += result.insertedCount;
    } catch (error: unknown) {
      const bulkError = error as {
        code?: number;
        writeErrors?: Array<{ code: number }>;
        result?: { insertedCount?: number };
      };
      const writeErrors = bulkError.writeErrors ?? [];
      const duplicateErrors = writeErrors.filter(
        (writeError) => writeError.code === 11000
      );
      const otherErrors = writeErrors.filter(
        (writeError) => writeError.code !== 11000
      );

      inserted += bulkError.result?.insertedCount ?? 0;
      duplicatesSkipped += duplicateErrors.length;

      if (bulkError.code === 11000 && writeErrors.length === 0) {
        duplicatesSkipped++;
      }

      if (
        otherErrors.length > 0 ||
        (writeErrors.length === 0 && bulkError.code !== 11000)
      ) {
        console.error("Bulk write error:", error);
      }
    }
  }

  try {
    const fileStream = createReadStream(filePath);
    const csvParser = parse({
      columns: true,
      delimiter: ",",
      skip_empty_lines: true
    });

    for await (const row of fileStream.pipe(csvParser)) {
      rowsRead++;
      const rawTime = row.record_time;
      if (!rawTime) continue;

      if (!firstTimestamp) firstTimestamp = rawTime;
      lastTimestamp = rawTime;

      const parsed = CSVSchema.safeParse(row);
      if (parsed.success) {
        batchBuffer.push(parsed.data);
      } else {
        const issues = parsed.error.issues;
        const isOnlyRangeIssue = issues.every(
          (issue) => issue.message === "INVALID"
        );

        if (isOnlyRangeIssue) {
          issues.forEach((issue) => {
            const columnName = issue.path[0];
            if (typeof columnName === "string" && columnName in invalidCounts) {
              invalidCounts[columnName]++;
            }
          });

          const repairedRow: Schema = {
            record_time: parseRecordTime(rawTime),
            air_pres: issues.some((issue) => issue.path.includes("air_pres"))
              ? null
              : Number(row.air_pres),
            air_temp: issues.some((issue) => issue.path.includes("air_temp"))
              ? null
              : Number(row.air_temp),
            water_temp: issues.some((issue) =>
              issue.path.includes("water_temp")
            )
              ? null
              : Number(row.water_temp),
            wind_dir: issues.some((issue) => issue.path.includes("wind_dir"))
              ? null
              : Number(row.wind_dir),
            wind_speed: issues.some((issue) =>
              issue.path.includes("wind_speed")
            )
              ? null
              : Number(row.wind_speed) * 3.6
          };
          batchBuffer.push(repairedRow);
        }
      }

      if (batchBuffer.length >= BATCH_SIZE) await flushBatch();
    }

    await flushBatch();

    const duration = ((performance.now() - startTime) / 1000).toFixed(1);
    const invalidSummary = Object.entries(invalidCounts)
      .filter(([, count]) => count > 0)
      .map(([column, count]) => `${column}: ${count}`)
      .join(", ");

    console.log(`\nImport finished in ${duration} s`);
    console.log(`  Rows read ............ ${rowsRead.toLocaleString()}`);
    console.log(`  Inserted ............. ${inserted.toLocaleString()}`);
    console.log(
      `  Duplicates skipped ... ${duplicatesSkipped.toLocaleString()}`
    );
    console.log(`  Invalid values ....... ${invalidSummary || "None"}`);
    console.log(
      `  Time range ........... ${firstTimestamp} -> ${lastTimestamp} (UTC)\n`
    );
  } finally {
    await closeDatabaseConnection();
    const memory_after = process.memoryUsage();
    console.log(`heap used after: ${memory_after.heapUsed}`);
    console.log(`rss used after: ${memory_after.rss}`);

    console.log(`heap difference: ${memory_after.heapUsed - memory.heapUsed}`);
    console.log(`rss difference: ${memory_after.rss - memory.rss}`);
  }
}

export { runImport };
