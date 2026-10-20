import { randomUUID } from "node:crypto";
import type { ClientSession, Collection, Db } from "mongodb";
import { loadAllAlertsConfig, type AlertsConfig } from "../config.js";
import { Collections } from "../collections.js";
import { closeDatabaseConnection, connectToDatabase } from "../db.js";
import { AlertDetector } from "../detection/detector.js";
import { buildRules } from "../detection/ruleFactories.js";
import type { AlertEvent, Reading } from "../types.js";

const ALERT_BATCH_SIZE = 1000;

function parseDateRange(from: string, to: string) {
  const fromDate = new Date(from);
  const toDate = new Date(to);
  if (
    Number.isNaN(fromDate.getTime()) ||
    Number.isNaN(toDate.getTime()) ||
    fromDate > toDate
  ) {
    throw new Error("Enter a valid date range, with --from on or before --to.");
  }
  const toDateExclusive = new Date(toDate);
  toDateExclusive.setUTCDate(toDateExclusive.getUTCDate() + 1);
  return { fromDate, toDateExclusive };
}

async function flushAlerts(
  collection: Collection<AlertEvent>,
  batch: AlertEvent[],
  session?: ClientSession
): Promise<void> {
  if (batch.length === 0) return;
  const alerts = batch.splice(0, batch.length);
  await collection.insertMany(alerts, session ? { session } : {});
}

async function stageDetectedAlerts(
  db: Db,
  stagedAlerts: Collection<AlertEvent>,
  config: AlertsConfig,
  fromDate: Date,
  toDateExclusive: Date
): Promise<void> {
  const detector = new AlertDetector(buildRules(config), fromDate);
  const cursor = db
    .collection<Reading>(Collections.readings)
    .find({
      record_time: {
        $gte: detector.getLookbackStart(),
        $lt: toDateExclusive
      }
    })
    .sort({ record_time: 1 });
  const batch: AlertEvent[] = [];

  try {
    for await (const reading of cursor) {
      batch.push(...detector.processReading(reading));
      if (batch.length >= ALERT_BATCH_SIZE) {
        await flushAlerts(stagedAlerts, batch);
      }
    }
    batch.push(...detector.finish());
    await flushAlerts(stagedAlerts, batch);
  } finally {
    await cursor.close();
  }
}

async function copyStagedAlerts(
  stagedAlerts: Collection<AlertEvent>,
  alerts: Collection<AlertEvent>,
  session: ClientSession
): Promise<void> {
  const cursor = stagedAlerts.find({}, { session });
  const batch: AlertEvent[] = [];
  try {
    for await (const alert of cursor) {
      batch.push(alert);
      if (batch.length >= ALERT_BATCH_SIZE) {
        await flushAlerts(alerts, batch, session);
      }
    }
    await flushAlerts(alerts, batch, session);
  } finally {
    await cursor.close();
  }
}

async function replaceAlertsForRange(
  db: Db,
  stagedAlerts: Collection<AlertEvent>,
  fromDate: Date,
  toDateExclusive: Date
): Promise<void> {
  const session = db.client.startSession();
  const alerts = db.collection<AlertEvent>(Collections.alerts);
  try {
    await session.withTransaction(async () => {
      await alerts.deleteMany(
        {
          startTime: { $lt: toDateExclusive },
          endTime: { $gte: fromDate }
        },
        { session }
      );
      await copyStagedAlerts(stagedAlerts, alerts, session);
    });
  } finally {
    await session.endSession();
  }
}

export async function detectCommand(from: string, to: string): Promise<void> {
  const { fromDate, toDateExclusive } = parseDateRange(from, to);
  const config = await loadAllAlertsConfig();
  const db = await connectToDatabase();
  const stagingName = `alert_stage_${randomUUID().replaceAll("-", "")}`;
  let stagingCreated = false;

  try {
    await db.createCollection(stagingName);
    stagingCreated = true;
    const stagedAlerts = db.collection<AlertEvent>(stagingName);
    await stageDetectedAlerts(
      db,
      stagedAlerts,
      config,
      fromDate,
      toDateExclusive
    );
    await replaceAlertsForRange(db, stagedAlerts, fromDate, toDateExclusive);
  } finally {
    try {
      if (stagingCreated) await db.dropCollection(stagingName);
    } finally {
      await closeDatabaseConnection();
    }
  }
}
