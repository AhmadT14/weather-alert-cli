import { z } from "zod";
import { connectToDatabase } from "../db.js";
import { loadAlertsConfig } from "../config/loadAlertsConfig.js";
import { Schema } from "../parsingData.js";

const AlertConfigSchema = z.object({
  TEMP_EXTREME_COLD: z.object({
    maxExclusive: z.number(),
    severity: z.enum(["warning", "advisory", "info"])
  }),
  TEMP_EXTREME_HEAT: z.object({
    minExclusive: z.number(),
    severity: z.enum(["warning", "advisory", "info"])
  })
});

const ActiveTempAlertSchema = z.object({
  code: z.enum(["TEMP_EXTREME_COLD", "TEMP_EXTREME_HEAT"]),
  severity: z.enum(["warning", "advisory", "info"]),
  startTime: z.date(),
  endTime: z.date(),
  readingsCount: z.number().int().positive(),
  peak: z.object({
    field: z.literal("air_temp"),
    value: z.number(),
    time: z.date()
  }),
  message: z.string()
});

type ActiveTempAlert = z.infer<typeof ActiveTempAlertSchema>;

function formatDuration(startTime: Date, endTime: Date): string {
  const totalMinutes = Math.floor(
    (endTime.getTime() - startTime.getTime()) / 60_000
  );
  return `${Math.floor(totalMinutes / 60)} h ${totalMinutes % 60} min`;
}

async function saveActiveTempAlert(
  activeTempAlert: ActiveTempAlert,
  config: z.infer<typeof AlertConfigSchema>
) {
  const isCold = activeTempAlert.code === "TEMP_EXTREME_COLD";
  const threshold = isCold
    ? config.TEMP_EXTREME_COLD.maxExclusive
    : config.TEMP_EXTREME_HEAT.minExclusive;
  activeTempAlert.message =
    `Temperature ${isCold ? "below" : "above"} ${threshold} C for ` +
    `${formatDuration(activeTempAlert.startTime, activeTempAlert.endTime)}, ` +
    `${isCold ? "lowest" : "highest"} ${activeTempAlert.peak.value.toFixed(1)} C`;

  const db = await connectToDatabase();
  await db
    .collection("alerts")
    .insertOne(ActiveTempAlertSchema.parse(activeTempAlert));
}

export async function detectTempAlerts(
  row: Schema,
  activeTempAlert: ActiveTempAlert | null = null,
  forceEnd = false
) {
  const config = await loadAlertsConfig(AlertConfigSchema);

  if (activeTempAlert && forceEnd) {
    await saveActiveTempAlert(activeTempAlert, config);
    activeTempAlert = null;
  }

  if (row.air_temp !== null && !activeTempAlert) {
    if (row.air_temp < config.TEMP_EXTREME_COLD.maxExclusive) {
      return (activeTempAlert = {
        code: "TEMP_EXTREME_COLD",
        severity: config.TEMP_EXTREME_COLD.severity,
        startTime: row.record_time,
        endTime: row.record_time,
        readingsCount: 1,
        peak: {
          field: "air_temp",
          value: row.air_temp,
          time: row.record_time
        },
        message: ""
      });
    } else if (config.TEMP_EXTREME_HEAT.minExclusive < row.air_temp)
      return (activeTempAlert = {
        code: "TEMP_EXTREME_HEAT",
        severity: config.TEMP_EXTREME_HEAT.severity,
        startTime: row.record_time,
        endTime: row.record_time,
        readingsCount: 1,
        peak: {
          field: "air_temp",
          value: row.air_temp,
          time: row.record_time
        },
        message: ""
      });
  } else if (row.air_temp !== null && activeTempAlert) {
    if (
      row.air_temp < config.TEMP_EXTREME_COLD.maxExclusive ||
      config.TEMP_EXTREME_HEAT.minExclusive < row.air_temp
    ) {
      activeTempAlert.readingsCount += 1;
      activeTempAlert.endTime = row.record_time;

      const isCold = activeTempAlert.code === "TEMP_EXTREME_COLD";
      if (
        (isCold && row.air_temp < activeTempAlert.peak.value) ||
        (!isCold && row.air_temp > activeTempAlert.peak.value)
      ) {
        activeTempAlert.peak = {
          field: "air_temp",
          value: row.air_temp,
          time: row.record_time
        };
      }
      return activeTempAlert;
    }
    await saveActiveTempAlert(activeTempAlert, config);
    return detectTempAlerts(row, null);
  }
  return activeTempAlert;
}
