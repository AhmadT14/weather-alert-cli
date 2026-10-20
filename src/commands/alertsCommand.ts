import { closeDatabaseConnection, connectToDatabase } from "../db.js";
import type { AlertEvent } from "../types.js";
import { Collections } from "../collections.js";

export async function alertsCommand(
  code?: string,
  severity?: string,
  from?: string,
  to?: string
) {
  const db = await connectToDatabase();
  try {
    const query: Record<string, unknown> = {};

    if (code) query["code"] = code;
    if (severity) query["severity"] = severity;

    if (from || to) {
      const startTimeFilter: Record<string, Date> = {};
      const endTimeFilter: Record<string, Date> = {};

      if (to) {
        const toExclusive = new Date(to);
        toExclusive.setUTCDate(toExclusive.getUTCDate() + 1);
        startTimeFilter["$lt"] = toExclusive;
      }

      if (from) endTimeFilter["$gte"] = new Date(from);

      if (Object.keys(startTimeFilter).length > 0) {
        query["startTime"] = startTimeFilter;
      }
      if (Object.keys(endTimeFilter).length > 0) {
        query["endTime"] = endTimeFilter;
      }
    }

    return await db
      .collection<AlertEvent>(Collections.alerts)
      .find(query)
      .sort({ startTime: -1 })
      .toArray();
  } finally {
    await closeDatabaseConnection();
  }
}
