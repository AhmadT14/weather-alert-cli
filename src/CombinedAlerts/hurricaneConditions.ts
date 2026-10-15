import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { Schema } from "../parsingData.js";

const AlertConfigSchema = z.object({
  HURRICANE_CONDITIONS: z.object({
    maxExclusive: z.number(),
    minExclusive: z.number(),
    severity: z.enum(["warning", "advisory", "info"])
  })
});

export const ActiveHurricaneSchema = z.object({
  code: z.literal("HURRICANE_CONDITIONS"),
  severity: z.enum(["warning", "advisory", "info"]),
  alertTime: z.date(),
  message: z.string()
});

export async function detectAlert(row: Schema) {
  if (row.air_pres === null || row.wind_speed === null) return null;

  const configText = await readFile(
    new URL("../config/alerts.json", import.meta.url),
    "utf8"
  );
  const config = AlertConfigSchema.parse(JSON.parse(configText));

  if (
    row.air_pres < config.HURRICANE_CONDITIONS.maxExclusive &&
    row.wind_speed > config.HURRICANE_CONDITIONS.minExclusive
  ) {
    return ActiveHurricaneSchema.parse({
      code: "HURRICANE_CONDITIONS",
      severity: config.HURRICANE_CONDITIONS.severity,
      alertTime: row.record_time,
      message: `Wind speed was ${row.wind_speed.toFixed(1)}`
    });
  }

  return null;
}
