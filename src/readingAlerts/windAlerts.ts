import { z } from "zod";
import { connectToDatabase } from "../db.js";
import { loadAlertsConfig } from "../config/loadAlertsConfig.js";
import { Schema } from "../parsingData.js";

const AlertConfigSchema = z.object({
  WIND_HIGH: z.object({
    minExclusive: z.number(),
    severity: z.enum(["warning", "advisory", "info"])
  }),
  WIND_STRONG: z.object({
    minInclusive: z.number(),
    maxInclusive: z.number(),
    severity: z.enum(["warning", "advisory", "info"])
  }),
  WIND_CALM: z.object({
    maxExclusive: z.number(),
    severity: z.enum(["warning", "advisory", "info"])
  })
});

export const ActiveWindAlertSchema = z.object({
  code: z.enum(["WIND_HIGH", "WIND_STRONG", "WIND_CALM"]),
  severity: z.enum(["warning", "advisory", "info"]),
  startTime: z.date(),
  endTime: z.date(),
  readingsCount: z.number().int().positive(),
  peak: z.object({
    field: z.literal("wind_speed"),
    value: z.number(),
    time: z.date()
  }),
  message: z.string()
});

type ActiveWindAlert = z.infer<typeof ActiveWindAlertSchema>;

function formatDuration(startTime: Date, endTime: Date): string {
  const totalMinutes = Math.floor(
    (endTime.getTime() - startTime.getTime()) / 60_000
  );
  return `${Math.floor(totalMinutes / 60)} h ${totalMinutes % 60} min`;
}

async function saveActiveWindAlert(
  activeWindAlert: ActiveWindAlert,
  config: z.infer<typeof AlertConfigSchema>
) {
  const condition =
    activeWindAlert.code === "WIND_HIGH"
      ? `Wind above ${config.WIND_HIGH.minExclusive} km/h`
      : activeWindAlert.code === "WIND_STRONG"
        ? `Wind from ${config.WIND_STRONG.minInclusive} to ${config.WIND_STRONG.maxInclusive} km/h`
        : `Wind below ${config.WIND_CALM.maxExclusive} km/h`;
  activeWindAlert.message =
    `${condition} for ${formatDuration(activeWindAlert.startTime, activeWindAlert.endTime)}, ` +
    `peak ${activeWindAlert.peak.value.toFixed(1)} km/h`;

  const db = await connectToDatabase();
  await db
    .collection("alerts")
    .insertOne(ActiveWindAlertSchema.parse(activeWindAlert));
}

export async function detectWindAlerts(
  row: Schema,
  activeWindAlert: ActiveWindAlert | null,
  forceEnd = false
) {
  const config = await loadAlertsConfig(AlertConfigSchema);

  if (activeWindAlert && forceEnd) {
    await saveActiveWindAlert(activeWindAlert, config);
    activeWindAlert = null;
  }

  if (row.wind_speed !== null && !activeWindAlert) {
    if (row.wind_speed > config.WIND_HIGH.minExclusive) {
      return (activeWindAlert = {
        code: "WIND_HIGH",
        severity: config.WIND_HIGH.severity,
        startTime: row.record_time,
        endTime: row.record_time,
        readingsCount: 1,
        peak: {
          field: "wind_speed",
          value: row.wind_speed,
          time: row.record_time
        },
        message: ""
      });
    } else if (
      config.WIND_STRONG.minInclusive <= row.wind_speed &&
      row.wind_speed <= config.WIND_STRONG.maxInclusive
    ) {
      return (activeWindAlert = {
        code: "WIND_STRONG",
        severity: config.WIND_STRONG.severity,
        startTime: row.record_time,
        endTime: row.record_time,
        readingsCount: 1,
        peak: {
          field: "wind_speed",
          value: row.wind_speed,
          time: row.record_time
        },
        message: ""
      });
    } else if (config.WIND_CALM.maxExclusive > row.wind_speed) {
      return (activeWindAlert = {
        code: "WIND_CALM",
        severity: config.WIND_CALM.severity,
        startTime: row.record_time,
        endTime: row.record_time,
        readingsCount: 1,
        peak: {
          field: "wind_speed",
          value: row.wind_speed,
          time: row.record_time
        },
        message: ""
      });
    }
  } else if (row.wind_speed !== null && activeWindAlert) {
    if (
      (row.wind_speed > config.WIND_HIGH.minExclusive &&
        activeWindAlert.code == "WIND_HIGH") ||
      (config.WIND_STRONG.minInclusive <= row.wind_speed &&
        row.wind_speed <= config.WIND_STRONG.maxInclusive &&
        activeWindAlert.code == "WIND_STRONG") ||
      (config.WIND_CALM.maxExclusive > row.wind_speed &&
        activeWindAlert.code == "WIND_CALM")
    ) {
      activeWindAlert.readingsCount += 1;
      activeWindAlert.endTime = row.record_time;

      if (activeWindAlert.peak.value < row.wind_speed) {
        activeWindAlert.peak = {
          field: "wind_speed",
          value: row.wind_speed,
          time: row.record_time
        };
      }
      return activeWindAlert;
    }
    await saveActiveWindAlert(activeWindAlert, config);
    return detectWindAlerts(row, null);
  }
  return activeWindAlert;
}
