import { z } from "zod";
import { connectToDatabase } from "../db.js";
import { loadAlertsConfig } from "../config/loadAlertsConfig.js";
import { Schema } from "../parsingData.js";

const AlertConfigSchema = z.object({
  PRESSURE_LOW: z.object({
    maxExclusive: z.number(),
    severity: z.enum(["warning", "advisory", "info"])
  }),
  PRESSURE_HIGH: z.object({
    minExclusive: z.number(),
    severity: z.enum(["warning", "advisory", "info"])
  })
});

const ActivePressureAlertSchema = z.object({
  code: z.enum(["PRESSURE_LOW", "PRESSURE_HIGH"]),
  severity: z.enum(["warning", "advisory", "info"]),
  startTime: z.date(),
  endTime: z.date(),
  readingsCount: z.number().int().positive(),
  peak: z.object({
    field: z.literal("air_pres"),
    value: z.number(),
    time: z.date()
  }),
  message: z.string()
});

type ActivePressureAlert = z.infer<typeof ActivePressureAlertSchema>;

function formatDuration(startTime: Date, endTime: Date): string {
  const totalMinutes = Math.floor(
    (endTime.getTime() - startTime.getTime()) / 60_000
  );
  return `${Math.floor(totalMinutes / 60)} h ${totalMinutes % 60} min`;
}

async function saveActivePressureAlert(
  activePressureAlert: ActivePressureAlert,
  config: z.infer<typeof AlertConfigSchema>
) {
  const isLowPressure = activePressureAlert.code === "PRESSURE_LOW";
  const threshold = isLowPressure
    ? config.PRESSURE_LOW.maxExclusive
    : config.PRESSURE_HIGH.minExclusive;
  activePressureAlert.message =
    `Pressure ${isLowPressure ? "below" : "above"} ${threshold} hPa for ` +
    `${formatDuration(activePressureAlert.startTime, activePressureAlert.endTime)}, ` +
    `${isLowPressure ? "lowest" : "highest"} ${activePressureAlert.peak.value.toFixed(1)} hPa`;

  const db = await connectToDatabase();
  await db
    .collection("alerts")
    .insertOne(ActivePressureAlertSchema.parse(activePressureAlert));
}

export async function detectPressureAlerts(
  row: Schema,
  activePressureAlert: ActivePressureAlert | null = null,
  forceEnd = false
) {
  const config = await loadAlertsConfig(AlertConfigSchema);

  if (activePressureAlert && forceEnd) {
    await saveActivePressureAlert(activePressureAlert, config);
    activePressureAlert = null;
  }

  if (row.air_pres !== null && !activePressureAlert) {
    if (row.air_pres < config.PRESSURE_LOW.maxExclusive) {
      return (activePressureAlert = {
        code: "PRESSURE_LOW",
        severity: config.PRESSURE_LOW.severity,
        startTime: row.record_time,
        endTime: row.record_time,
        readingsCount: 1,
        peak: {
          field: "air_pres",
          value: row.air_pres,
          time: row.record_time
        },
        message: ""
      });
    } else if (config.PRESSURE_HIGH.minExclusive < row.air_pres)
      return (activePressureAlert = {
        code: "PRESSURE_HIGH",
        severity: config.PRESSURE_HIGH.severity,
        startTime: row.record_time,
        endTime: row.record_time,
        readingsCount: 1,
        peak: {
          field: "air_pres",
          value: row.air_pres,
          time: row.record_time
        },
        message: ""
      });
  } else if (row.air_pres !== null && activePressureAlert) {
    if (
      row.air_pres < config.PRESSURE_LOW.maxExclusive ||
      config.PRESSURE_HIGH.minExclusive < row.air_pres
    ) {
      activePressureAlert.readingsCount += 1;
      activePressureAlert.endTime = row.record_time;

      const isLowPressure = activePressureAlert.code === "PRESSURE_LOW";
      if (
        (isLowPressure && row.air_pres < activePressureAlert.peak.value) ||
        (!isLowPressure && row.air_pres > activePressureAlert.peak.value)
      ) {
        activePressureAlert.peak = {
          field: "air_pres",
          value: row.air_pres,
          time: row.record_time
        };
      }
      return activePressureAlert;
    }
    await saveActivePressureAlert(activePressureAlert, config);
    return detectPressureAlerts(row, null);
  }
  return activePressureAlert;
}
