import { MongoMemoryServer } from "mongodb-memory-server";
import { expect, test } from "vitest";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

let mongo: MongoMemoryServer;
let runImport: typeof import("../../parsingData.js").runImport;
let detectCommand: typeof import("../../detectCommand.js").detectCommand;
let alertsCommand: typeof import("../../alertsCommand.js").alertsCommand;
let connectToDatabase: typeof import("../../db.js").connectToDatabase;
let closeDatabaseConnection: typeof import("../../db.js").closeDatabaseConnection;

test("imports and detects the fixture in an isolated MongoDB", async () => {
  mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri();

  ({ runImport } = await import("../../parsingData.js"));
  ({ detectCommand } = await import("../../detectCommand.js"));
  ({ alertsCommand } = await import("../../alertsCommand.js"));
  ({ connectToDatabase, closeDatabaseConnection } =
    await import("../../db.js"));

  const fixturePath = fileURLToPath(
    new URL("../../../fixtures/all_alerts.csv", import.meta.url)
  );
  const expectedPath = new URL(
    "../../../fixtures/all_alerts.expected.json",
    import.meta.url
  );
  const expected = JSON.parse(await readFile(expectedPath, "utf8")) as {
    totalAlerts: number;
    alertsByCode: Record<string, number>;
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
    const alertsByCode = alerts.reduce<Record<string, number>>(
      (counts, alert) => {
        counts[alert.code as string] = (counts[alert.code as string] ?? 0) + 1;
        return counts;
      },
      {}
    );

    expect(alertsByCode).toEqual(expected.alertsByCode);
    expect(alerts).toHaveLength(expected.totalAlerts);
  } finally {
    await closeDatabaseConnection();
    await mongo.stop();
  }
}, 30_000);
