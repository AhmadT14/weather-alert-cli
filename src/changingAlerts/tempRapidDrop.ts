import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { Schema } from "../parsingData.js";

const AlertConfigSchema = z.object({
  TEMP_RAPID_DROP: z.object({
    difference: z.number().positive(),
    severity: z.enum(["warning", "advisory", "info"]),
    duration: z.number().int().positive()
  })
});

export const ActiveTempRapidDropSchema = z.object({
  code: z.literal("TEMP_RAPID_DROP"),
  severity: z.enum(["warning", "advisory", "info"]),
  readingsCount: z.number().int().positive(),
  alertTime: z.date(),
  peak: z.object({
    field: z.literal("air_temp"),
    value: z.number(),
    time: z.date()
  }),
  message: z.string()
});

export type ActiveTempRapidDrop = z.infer<typeof ActiveTempRapidDropSchema>;

export async function detectAlert(
  windowRows: Schema[]
): Promise<ActiveTempRapidDrop | null> {
  const currentRow = windowRows[windowRows.length - 1];
  if (!currentRow || currentRow.air_temp === null) return null;

  const configText = await readFile(
    new URL("../config/alerts.json", import.meta.url),
    "utf8"
  );
  const config = AlertConfigSchema.parse(JSON.parse(configText));
  const earlierTemperatureRows = windowRows
    .slice(0, -1)
    .filter(
      (row): row is Schema & { air_temp: number } => row.air_temp !== null
    );

  if (earlierTemperatureRows.length === 0) return null;

  const peakRow = earlierTemperatureRows.reduce((peak, row) =>
    row.air_temp > peak.air_temp ? row : peak
  );
  const drop = peakRow.air_temp - currentRow.air_temp;

  if (drop <= config.TEMP_RAPID_DROP.difference) return null;

  return ActiveTempRapidDropSchema.parse({
    code: "TEMP_RAPID_DROP",
    severity: config.TEMP_RAPID_DROP.severity,
    readingsCount: earlierTemperatureRows.length + 1,
    alertTime: currentRow.record_time,
    peak: {
      field: "air_temp",
      value: peakRow.air_temp,
      time: peakRow.record_time
    },
    message: `Temperature dropped ${drop.toFixed(1)} C`
  });
}
