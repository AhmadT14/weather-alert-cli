import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { Schema } from "../parsingData.js";

const AlertConfigSchema = z.object({
  WIND_CHILL: z.object({
    maxExclusive: z.number(),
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
  if (row.air_temp === null || row.wind_speed === null) return null;
  if (row.air_temp > 10 || row.wind_speed <= 4.8) return null;

  const configText = await readFile(
    new URL("../config/alerts.json", import.meta.url),
    "utf8"
  );
  const config = AlertConfigSchema.parse(JSON.parse(configText));
  const windSpeedPower = row.wind_speed ** 0.16;
  const windChill =
    13.12 +
    0.6215 * row.air_temp -
    11.37 * windSpeedPower +
    0.3965 * row.air_temp * windSpeedPower;

  if (windChill >= config.WIND_CHILL.maxExclusive) return null;

  return ActiveWindChillSchema.parse({
    code: "WIND_CHILL",
    severity: config.WIND_CHILL.severity,
    alertTime: row.record_time,
    message: `Wind chill was ${windChill.toFixed(1)} C`
  });
}
