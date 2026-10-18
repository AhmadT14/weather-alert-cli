import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { Schema } from "../parsingData.js";

const AlertConfigSchema = z.object({
  WIND_DIR_SHIFT: z.object({
    difference: z.number().positive(),
    severity: z.enum(["warning", "advisory", "info"]),
    duration: z.number().int().positive()
  })
});

export const ActiveWindDirShiftSchema = z.object({
  code: z.literal("WIND_DIR_SHIFT"),
  severity: z.enum(["warning", "advisory", "info"]),
  readingsCount: z.number().int().positive(),
  alertTime: z.date(),
  peak: z.object({
    field: z.literal("wind_dir"),
    value: z.number(),
    time: z.date()
  }),
  message: z.string()
});

export type ActiveWindDirShift = z.infer<typeof ActiveWindDirShiftSchema>;

function shortestAngleDifference(first: number, second: number): number {
  const difference = Math.abs(first - second);
  return Math.min(difference, 360 - difference);
}

export async function detectAlert(
  windowRows: Schema[]
): Promise<ActiveWindDirShift | null> {
  const currentRow = windowRows[windowRows.length - 1];
  if (!currentRow || currentRow.wind_dir === null) return null;

  const configText = await readFile(
    new URL("../config/alerts.json", import.meta.url),
    "utf8"
  );
  const config = AlertConfigSchema.parse(JSON.parse(configText));
  const earlierRows = windowRows
    .slice(0, -1)
    .filter(
      (row): row is Schema & { wind_dir: number } => row.wind_dir !== null
    );

  if (earlierRows.length === 0) return null;

  const currentDirection = currentRow.wind_dir;
  const firstEarlierRow = earlierRows[0];
  if (!firstEarlierRow) return null;

  let largestShift = {
    row: firstEarlierRow,
    shift: shortestAngleDifference(firstEarlierRow.wind_dir, currentDirection)
  };
  for (const row of earlierRows.slice(1)) {
    const shift = shortestAngleDifference(row.wind_dir, currentDirection);
    if (shift > largestShift.shift) {
      largestShift = { row, shift };
    }
  }
  if (largestShift.shift <= config.WIND_DIR_SHIFT.difference) return null;

  return ActiveWindDirShiftSchema.parse({
    code: "WIND_DIR_SHIFT",
    severity: config.WIND_DIR_SHIFT.severity,
    readingsCount: earlierRows.length + 1,
    alertTime: currentRow.record_time,
    peak: {
      field: "wind_dir",
      value: largestShift.row.wind_dir,
      time: largestShift.row.record_time
    },
    message: `Wind direction changed ${largestShift.shift.toFixed(1)} degrees`
  });
}
