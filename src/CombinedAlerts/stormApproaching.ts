import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { Schema } from "../parsingData.js";

const AlertConfigSchema = z.object({
  STORM_APPROACHING: z.object({
    maxInclusive: z.number(),
    pressureDrop: z.number().positive(),
    windIncrease: z.number().positive(),
    severity: z.enum(["warning", "advisory", "info"]),
    duration: z.number().int().positive()
  })
});

export const ActiveStormApproachingSchema = z.object({
  code: z.literal("STORM_APPROACHING"),
  severity: z.enum(["warning", "advisory", "info"]),
  readingsCount: z.number().int().positive(),
  alertTime: z.date(),
  peak: z.object({
    field: z.literal("wind_speed"),
    value: z.number(),
    time: z.date()
  }),
  message: z.string()
});

export type ActiveStormApproaching = z.infer<
  typeof ActiveStormApproachingSchema
>;

export async function detectAlert(
  windowRows: Schema[]
): Promise<ActiveStormApproaching | null> {
  const currentRow = windowRows[windowRows.length - 1];
  if (
    !currentRow ||
    currentRow.air_pres === null ||
    currentRow.wind_speed === null
  ) {
    return null;
  }

  const configText = await readFile(
    new URL("../config/alerts.json", import.meta.url),
    "utf8"
  );
  const config = AlertConfigSchema.parse(JSON.parse(configText));
  const earlierRows = windowRows.slice(0, -1);
  const pressureRows = earlierRows.filter(
    (row): row is Schema & { air_pres: number } => row.air_pres !== null
  );
  const windRows = earlierRows.filter(
    (row): row is Schema & { wind_speed: number } => row.wind_speed !== null
  );

  if (pressureRows.length === 0 || windRows.length === 0) return null;

  const highestPressureRow = pressureRows.reduce((highest, row) =>
    row.air_pres > highest.air_pres ? row : highest
  );
  const lowestWindRow = windRows.reduce((lowest, row) =>
    row.wind_speed < lowest.wind_speed ? row : lowest
  );
  const pressureDrop = highestPressureRow.air_pres - currentRow.air_pres;
  const windIncrease = currentRow.wind_speed - lowestWindRow.wind_speed;

  if (
    pressureDrop <= config.STORM_APPROACHING.pressureDrop ||
    windIncrease <= config.STORM_APPROACHING.windIncrease ||
    currentRow.wind_speed > config.STORM_APPROACHING.maxInclusive
  ) {
    return null;
  }

  return ActiveStormApproachingSchema.parse({
    code: "STORM_APPROACHING",
    severity: config.STORM_APPROACHING.severity,
    readingsCount: Math.max(pressureRows.length, windRows.length) + 1,
    alertTime: currentRow.record_time,
    peak: {
      field: "wind_speed",
      value: lowestWindRow.wind_speed,
      time: lowestWindRow.record_time
    },
    message: `Pressure dropped ${pressureDrop.toFixed(1)} hPa and wind rose ${windIncrease.toFixed(1)} km/h`
  });
}
