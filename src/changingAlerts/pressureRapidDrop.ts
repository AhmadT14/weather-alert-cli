import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { Schema } from "../parsingData.js";

const AlertConfigSchema = z.object({
  PRESSURE_RAPID_DROP: z.object({
    difference: z.number().positive(),
    severity: z.enum(["warning", "advisory", "info"]),
    duration: z.number().int().positive()
  })
});

export const ActivePressureRapidDropSchema = z.object({
  code: z.literal("PRESSURE_RAPID_DROP"),
  severity: z.enum(["warning", "advisory", "info"]),
  readingsCount: z.number().int().positive(),
  alertTime: z.date(),
  peak: z.object({
    field: z.literal("air_pres"),
    value: z.number(),
    time: z.date()
  }),
  message: z.string()
});

export type ActivePressureRapidDrop = z.infer<
  typeof ActivePressureRapidDropSchema
>;

export async function detectAlert(
  windowRows: Schema[]
): Promise<ActivePressureRapidDrop | null> {
  const currentRow = windowRows[windowRows.length - 1];
  if (!currentRow || currentRow.air_pres === null) return null;

  const configText = await readFile(
    new URL("../config/alerts.json", import.meta.url),
    "utf8"
  );
  const config = AlertConfigSchema.parse(JSON.parse(configText));
  const earlierPressureRows = windowRows
    .slice(0, -1)
    .filter(
      (row): row is Schema & { air_pres: number } => row.air_pres !== null
    );

  if (earlierPressureRows.length === 0) return null;

  const peakRow = earlierPressureRows.reduce((peak, row) =>
    row.air_pres > peak.air_pres ? row : peak
  );
  const drop = peakRow.air_pres - currentRow.air_pres;

  if (drop <= config.PRESSURE_RAPID_DROP.difference) return null;

  return ActivePressureRapidDropSchema.parse({
    code: "PRESSURE_RAPID_DROP",
    severity: config.PRESSURE_RAPID_DROP.severity,
    readingsCount: earlierPressureRows.length + 1,
    alertTime: currentRow.record_time,
    peak: {
      field: "air_pres",
      value: peakRow.air_pres,
      time: peakRow.record_time
    },
    message: `Pressure dropped ${drop.toFixed(1)} hPa`
  });
}
