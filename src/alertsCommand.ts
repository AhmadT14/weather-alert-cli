import { closeDatabaseConnection, connectToDatabase } from "./db.js";

export async function alertsCommand(
  code?: string,
  severity?: string,
  from?: string,
  to?: string
) {
  const db = await connectToDatabase();
  try {
    const query: Record<string, unknown> = {};

    if (code) query.code = code;
    if (severity) query.severity = severity;

    if (from || to) {
      const dateRange: Record<string, Date> = {};

      if (from) dateRange.$gte = new Date(from);

      if (to) {
        const toExclusive = new Date(to);
        toExclusive.setUTCDate(toExclusive.getUTCDate() + 1);
        dateRange.$lt = toExclusive;
      }

      query.$or = [{ alertTime: dateRange }, { startTime: dateRange }];
    }

    return await db.collection("alerts").find(query).toArray();
  } finally {
    await closeDatabaseConnection();
  }
}
