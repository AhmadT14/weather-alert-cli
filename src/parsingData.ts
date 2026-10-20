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

const numericFieldRules = {
  air_pres: { min: 850, max: 1090 },
  air_temp: { min: -90, max: 60 },
  water_temp: { min: -5, max: 40 },
  wind_dir: { min: 0, max: 360 },
  wind_speed: { min: 0, max: 400, multiplier: 3.6 }
} as const;

type NumericField = keyof typeof numericFieldRules;
type NumericIssue = "empty" | "non-numeric" | "out-of-range";

function parseNumericField(
  rawValue: unknown,
  field: NumericField
): { value: number | null; issue: NumericIssue | null } {
  if (
    rawValue === null ||
    rawValue === undefined ||
    String(rawValue).trim() === ""
  ) {
    return { value: null, issue: "empty" };
  }

  const number = Number(rawValue);
  if (!Number.isFinite(number)) {
    return { value: null, issue: "non-numeric" };
  }

  const rule = numericFieldRules[field];
  const value = "multiplier" in rule ? number * rule.multiplier : number;
  if (value < rule.min || value > rule.max) {
    return { value: null, issue: "out-of-range" };
  }

  return { value, issue: null };
}

const CSVSchema = z.object({
  record_time: z.preprocess(
    (value) => (typeof value === "string" ? parseRecordTime(value) : value),
    z.coerce.date()
  ),
  air_pres: z.number().nullable(),
  air_temp: z.number().nullable(),
  water_temp: z.number().nullable(),
  wind_dir: z.number().nullable(),
  wind_speed: z.number().nullable()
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
  let skippedBadTime = 0;
  const issueCounts: Record<NumericIssue, Record<NumericField, number>> = {
    empty: {
      air_pres: 0,
      air_temp: 0,
      water_temp: 0,
      wind_dir: 0,
      wind_speed: 0
    },
    "non-numeric": {
      air_pres: 0,
      air_temp: 0,
      water_temp: 0,
      wind_dir: 0,
      wind_speed: 0
    },
    "out-of-range": {
      air_pres: 0,
      air_temp: 0,
      water_temp: 0,
      wind_dir: 0,
      wind_speed: 0
    }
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
      if (typeof rawTime !== "string" || rawTime.trim() === "") {
        skippedBadTime++;
        continue;
      }

      const parsedTime = CSVSchema.shape.record_time.safeParse(rawTime);
      if (!parsedTime.success) {
        skippedBadTime++;
        continue;
      }

      if (!firstTimestamp) firstTimestamp = rawTime;
      lastTimestamp = rawTime;

      const numericValues = {
        air_pres: parseNumericField(row.air_pres, "air_pres"),
        air_temp: parseNumericField(row.air_temp, "air_temp"),
        water_temp: parseNumericField(row.water_temp, "water_temp"),
        wind_dir: parseNumericField(row.wind_dir, "wind_dir"),
        wind_speed: parseNumericField(row.wind_speed, "wind_speed")
      };

      for (const [field, result] of Object.entries(numericValues) as [
        NumericField,
        (typeof numericValues)[NumericField]
      ][]) {
        if (result.issue) issueCounts[result.issue][field]++;
      }

      const parsed = CSVSchema.safeParse({
        record_time: parsedTime.data,
        air_pres: numericValues.air_pres.value,
        air_temp: numericValues.air_temp.value,
        water_temp: numericValues.water_temp.value,
        wind_dir: numericValues.wind_dir.value,
        wind_speed: numericValues.wind_speed.value
      });
      if (parsed.success) {
        batchBuffer.push(parsed.data);
      }

      if (batchBuffer.length >= BATCH_SIZE) await flushBatch();
    }

    await flushBatch();

    const duration = ((performance.now() - startTime) / 1000).toFixed(1);
    const formatIssueCounts = (counts: Record<NumericField, number>) =>
      Object.entries(counts)
        .filter(([, count]) => count > 0)
        .map(([field, count]) => `${field}: ${count}`)
        .join(", ") || "None";

    console.log(`\nImport finished in ${duration} s`);
    console.log(`  Rows read ............ ${rowsRead.toLocaleString()}`);
    console.log(`  Inserted ............. ${inserted.toLocaleString()}`);
    console.log(
      `  Duplicates skipped ... ${duplicatesSkipped.toLocaleString()}`
    );
    console.log(`  Skipped (bad time) .. ${skippedBadTime.toLocaleString()}`);
    console.log(
      `  Empty values ......... ${formatIssueCounts(issueCounts.empty)}`
    );
    console.log(
      `  Non-numeric values ... ${formatIssueCounts(issueCounts["non-numeric"])}`
    );
    console.log(
      `  Out-of-range values .. ${formatIssueCounts(issueCounts["out-of-range"])}`
    );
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
