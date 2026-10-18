import { z } from "zod";
import { connectToDatabase } from "../db.js";
import { loadAlertsConfig } from "../config/loadAlertsConfig.js";
import { Schema } from "../parsingData.js";

const AlertConfigSchema = z.object({
  WATER_COLD: z.object({
    maxExclusive: z.number(),
    severity: z.enum(["warning", "advisory", "info"])
  }),
  WATER_HOT: z.object({
    minExclusive: z.number(),
    severity: z.enum(["warning", "advisory", "info"])
  })
});

const ActiveWaterAlertSchema = z.object({
  code: z.enum(["WATER_COLD", "WATER_HOT"]),
  severity: z.enum(["warning", "advisory", "info"]),
  startTime: z.date(),
  endTime: z.date(),
  readingsCount: z.number().int().positive(),
  peak: z.object({
    field: z.literal("water_temp"),
    value: z.number(),
    time: z.date()
  }),
  message: z.string()
});

type ActiveWaterAlert = z.infer<typeof ActiveWaterAlertSchema>;

function formatDuration(startTime: Date, endTime: Date): string {
  const totalMinutes = Math.floor(
    (endTime.getTime() - startTime.getTime()) / 60_000
  );
  return `${Math.floor(totalMinutes / 60)} h ${totalMinutes % 60} min`;
}

async function saveActiveWaterAlert(
  activeWaterAlert: ActiveWaterAlert,
  config: z.infer<typeof AlertConfigSchema>
) {
  const isColdWater = activeWaterAlert.code === "WATER_COLD";
  const threshold = isColdWater
    ? config.WATER_COLD.maxExclusive
    : config.WATER_HOT.minExclusive;
  activeWaterAlert.message =
    `Water temperature ${isColdWater ? "below" : "above"} ${threshold} C for ` +
    `${formatDuration(activeWaterAlert.startTime, activeWaterAlert.endTime)}, ` +
    `${isColdWater ? "lowest" : "highest"} ${activeWaterAlert.peak.value.toFixed(1)} C`;

  const db = await connectToDatabase();
  await db
    .collection("alerts")
    .insertOne(ActiveWaterAlertSchema.parse(activeWaterAlert));
}

export async function detectWaterAlerts(
  row: Schema,
  activeWaterAlert: ActiveWaterAlert | null = null,
  forceEnd = false
) {
  const config = await loadAlertsConfig(AlertConfigSchema);

  if (activeWaterAlert && forceEnd) {
    await saveActiveWaterAlert(activeWaterAlert, config);
    activeWaterAlert = null;
  }

  if (row.water_temp !== null && !activeWaterAlert) {
    if (row.water_temp < config.WATER_COLD.maxExclusive) {
      return (activeWaterAlert = {
        code: "WATER_COLD",
        severity: config.WATER_COLD.severity,
        startTime: row.record_time,
        endTime: row.record_time,
        readingsCount: 1,
        peak: {
          field: "water_temp",
          value: row.water_temp,
          time: row.record_time
        },
        message: ""
      });
    } else if (config.WATER_HOT.minExclusive < row.water_temp)
      return (activeWaterAlert = {
        code: "WATER_HOT",
        severity: config.WATER_HOT.severity,
        startTime: row.record_time,
        endTime: row.record_time,
        readingsCount: 1,
        peak: {
          field: "water_temp",
          value: row.water_temp,
          time: row.record_time
        },
        message: ""
      });
  } else if (row.water_temp !== null && activeWaterAlert) {
    if (
      row.water_temp < config.WATER_COLD.maxExclusive ||
      config.WATER_HOT.minExclusive < row.water_temp
    ) {
      activeWaterAlert.readingsCount += 1;
      activeWaterAlert.endTime = row.record_time;

      const isColdWater = activeWaterAlert.code === "WATER_COLD";
      if (
        (isColdWater && row.water_temp < activeWaterAlert.peak.value) ||
        (!isColdWater && row.water_temp > activeWaterAlert.peak.value)
      ) {
        activeWaterAlert.peak = {
          field: "water_temp",
          value: row.water_temp,
          time: row.record_time
        };
      }
      return activeWaterAlert;
    }
    await saveActiveWaterAlert(activeWaterAlert, config);
    return detectWaterAlerts(row, null);
  }
  return activeWaterAlert;
}
