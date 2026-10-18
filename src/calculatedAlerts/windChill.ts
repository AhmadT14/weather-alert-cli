import { z } from "zod";
import { loadAlertsConfig } from "../config/loadAlertsConfig.js";
import type { Schema } from "../parsingData.js";

const AlertConfigSchema = z.object({
  WIND_CHILL: z.object({
    airTempMaxInclusive: z.number(),
    windSpeedMinExclusive: z.number(),
    airChillMaxExclusive: z.number(),
    severity: z.enum(["warning", "advisory", "info"])
  })
});

export const ActiveWindChillSchema = z.object({
  code: z.literal("WIND_CHILL"),
  severity: z.enum(["warning", "advisory", "info"]),
  alertTime: z.date(),
  message: z.string()
});

export async function formula(row: Schema) {
  const config = await loadAlertsConfig(AlertConfigSchema);
  if (row.air_temp === null || row.wind_speed === null) return null;
  if (
    row.air_temp > config.WIND_CHILL.airTempMaxInclusive ||
    row.wind_speed <= config.WIND_CHILL.windSpeedMinExclusive
  )
    return null;

  const windSpeedPower = row.wind_speed ** 0.16;
  const windChill =
    13.12 +
    0.6215 * row.air_temp -
    11.37 * windSpeedPower +
    0.3965 * row.air_temp * windSpeedPower;

  if (windChill >= config.WIND_CHILL.airChillMaxExclusive) return null;

  return ActiveWindChillSchema.parse({
    code: "WIND_CHILL",
    severity: config.WIND_CHILL.severity,
    alertTime: row.record_time,
    message: `Wind chill was ${windChill.toFixed(1)} C`
  });
}
