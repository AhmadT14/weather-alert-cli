import { MongoMemoryReplSet } from "mongodb-memory-server";
import { expect, test } from "vitest";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

let mongo: MongoMemoryReplSet;
let runImport: typeof import("../../src/commands/importCommand.js").runImport;
let detectCommand: typeof import("../../src/commands/detectCommand.js").detectCommand;
let alertsCommand: typeof import("../../src/commands/alertsCommand.js").alertsCommand;
let connectToDatabase: typeof import("../../src/db.js").connectToDatabase;
let closeDatabaseConnection: typeof import("../../src/db.js").closeDatabaseConnection;

type ExpectedAlert = {
  code: string;
  severity: string;
  readingsCount: number;
  message: string;
  startTime: string;
  endTime: string;
  peak: {
    field: string;
    value: number;
    time: string;
  };
};

test("imports and detects the fixture in an isolated MongoDB", async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env["MONGODB_URI"] = mongo.getUri();

  ({ runImport } = await import("../../src/commands/importCommand.js"));
  ({ detectCommand } = await import("../../src/commands/detectCommand.js"));
  ({ alertsCommand } = await import("../../src/commands/alertsCommand.js"));
  ({ connectToDatabase, closeDatabaseConnection } =
    await import("../../src/db.js"));

  const fixturePath = fileURLToPath(
    new URL("../../fixtures/all_alerts.csv", import.meta.url)
  );
  const expectedPath = new URL(
    "../../fixtures/all_alerts.expected.json",
    import.meta.url
  );
  const expected = JSON.parse(await readFile(expectedPath, "utf8")) as {
    alerts: ExpectedAlert[];
  };

  try {
    await runImport(fixturePath);
    const db = await connectToDatabase();
    const firstImportCount = await db.collection("data").countDocuments();
    expect(firstImportCount).toBeGreaterThan(0);
    await closeDatabaseConnection();

    await runImport(fixturePath);
    const dbAfterReimport = await connectToDatabase();
    const reimportCount = await dbAfterReimport
      .collection("data")
      .countDocuments();
    expect(reimportCount).toBe(firstImportCount);
    await closeDatabaseConnection();

    await detectCommand("2018-01-01", "2018-01-01");
    const alerts = await alertsCommand();
    const normalizedAlerts = alerts
      .map((alert) => ({
        code: alert.code,
        severity: alert.severity,
        readingsCount: alert.readingsCount,
        message: alert.message,
        startTime: alert.startTime.toISOString(),
        endTime: alert.endTime.toISOString(),
        peak: {
          field: alert.peak.field,
          value: alert.peak.value,
          time: alert.peak.time.toISOString()
        }
      }))
      .sort(
        (left, right) =>
          left.code.localeCompare(right.code) ||
          left.startTime.localeCompare(right.startTime)
      );
    expect(normalizedAlerts).toHaveLength(expected.alerts.length);
    for (const [index, actual] of normalizedAlerts.entries()) {
      const expectedAlert = expected.alerts[index];
      if (!expectedAlert) {
        throw new Error(`Missing expected alert at index ${String(index)}.`);
      }
      expect(actual).toMatchObject({
        code: expectedAlert.code,
        severity: expectedAlert.severity,
        readingsCount: expectedAlert.readingsCount,
        message: expectedAlert.message,
        startTime: expectedAlert.startTime,
        endTime: expectedAlert.endTime,
        peak: {
          field: expectedAlert.peak.field,
          time: expectedAlert.peak.time
        }
      });
      expect(actual.peak.value).toBeCloseTo(expectedAlert.peak.value, 14);
    }
  } finally {
    await closeDatabaseConnection();
    await mongo.stop();
  }
}, 30_000);
