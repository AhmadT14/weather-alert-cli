//all alerts together
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { closeDatabaseConnection, connectToDatabase } from "./db.js";
import { detectWindAlerts } from "./readingAlerts/windAlerts.js";
import { detectTempAlerts } from "./readingAlerts/tempAlerts.js";
import { detectPressureAlerts } from "./readingAlerts/pressureAlerts.js";
import { detectWaterAlerts } from "./readingAlerts/waterAlerts.js";
import type { Schema } from "./parsingData.js";
import { detectAlert as detectTempRapidDrop } from "./changingAlerts/tempRapidDrop.js";
import { detectAlert as detectPressureRapidDrop } from "./changingAlerts/pressureRapidDrop.js";
import { detectAlert as detectWindShift } from "./changingAlerts/windDirShift.js";
import { formula as detectWindChill } from "./calculatedAlerts/windChill.js";
import { detectAlert as detecthurricane } from "./CombinedAlerts/hurricaneConditions.js";
import { detectAlert as detecStormApproach } from "./CombinedAlerts/stormApproaching.js";
import { detectAlert as detecStormWarning } from "./CombinedAlerts/stormWarning.js";

const WindowDurationConfigSchema = z.object({
  TEMP_RAPID_DROP: z.object({ duration: z.number().int().positive() }),
  PRESSURE_RAPID_DROP: z.object({ duration: z.number().int().positive() }),
  WIND_DIR_SHIFT: z.object({ duration: z.number().int().positive() }),
  STORM_WARNING: z.object({ duration: z.number().int().positive() }),
  STORM_APPROACHING: z.object({ duration: z.number().int().positive() })
});

export async function detectCommand(from: string, to: string) {
  const fromDate = new Date(from);
  const toDate = new Date(to);
  if (
    Number.isNaN(fromDate.getTime()) ||
    Number.isNaN(toDate.getTime()) ||
    fromDate > toDate
  ) {
    throw new Error("Enter a valid date range, with --from on or before --to.");
  }
  const toDateExclusive = new Date(toDate);
  toDateExclusive.setUTCDate(toDateExclusive.getUTCDate() + 1);

  const configText = await readFile(
    new URL("./config/alerts.json", import.meta.url),
    "utf8"
  );
  const config = WindowDurationConfigSchema.parse(JSON.parse(configText));

  let activeWindAlert = null;
  let activeTempAlert = null;
  let activePressureAlert = null;
  let activeWaterAlert = null;

  let tempWindow: Schema[] = [];
  let presWindow: Schema[] = [];
  let windWindow: Schema[] = [];
  let stormWarningWindow: Schema[] = [];
  let stormApproachgWindow: Schema[] = [];

  let tempWindowStart: number | null = null;
  let presWindowStart: number | null = null;
  let windWindowStart: number | null = null;
  let stormWarningStart: number | null = null;
  let stormApproachStart: number | null = null;

  let rapidTempDropAlertedInWindow = false;
  let rapidPresDropAlertedInWindow = false;
  let windWindowShiftAlertedInWindow = false;
  let stormWarningAlertedInWindow = false;
  let stormApproachAlertedInWindow = false;

  const millisecondsPerHour = 60 * 60 * 1000;
  const tempWindowDurationMs =
    config.TEMP_RAPID_DROP.duration * millisecondsPerHour;
  const pressureWindowDurationMs =
    config.PRESSURE_RAPID_DROP.duration * millisecondsPerHour;
  const windWindowDurationMs =
    config.WIND_DIR_SHIFT.duration * millisecondsPerHour;
  const stormWarningWindowDurationMs =
    config.STORM_WARNING.duration * millisecondsPerHour;
  const stormApproachWindowDurationMs =
    config.STORM_APPROACHING.duration * millisecondsPerHour;

  const db = await connectToDatabase();
  const cursor = db
    .collection<Schema>("data")
    .find({ record_time: { $gte: fromDate, $lt: toDateExclusive } })
    .sort({ record_time: 1 });

  try {
    await db.collection("alerts").deleteMany({
      $or: [
        { alertTime: { $gte: fromDate, $lt: toDateExclusive } },
        { startTime: { $lt: toDateExclusive }, endTime: { $gte: fromDate } }
      ]
    });

    for await (const row of cursor) {
      activeWindAlert = await detectWindAlerts(row, activeWindAlert);
      activeTempAlert = await detectTempAlerts(row, activeTempAlert);
      activePressureAlert = await detectPressureAlerts(
        row,
        activePressureAlert
      );
      activeWaterAlert = await detectWaterAlerts(row, activeWaterAlert);
      const hurricaneAlert = await detecthurricane(row);
      if (hurricaneAlert) {
        await db.collection("alerts").insertOne(hurricaneAlert);
      }

      const windChillAlert = await detectWindChill(row);
      if (windChillAlert) {
        await db.collection("alerts").insertOne(windChillAlert);
      }

      const rowTime = row.record_time.getTime();
      if (
        tempWindowStart === null ||
        rowTime - tempWindowStart > tempWindowDurationMs
      ) {
        tempWindow = [];
        tempWindowStart = rowTime;
        rapidTempDropAlertedInWindow = false;
      }

      tempWindow.push(row);
      if (
        presWindowStart === null ||
        rowTime - presWindowStart > pressureWindowDurationMs
      ) {
        presWindow = [];
        presWindowStart = rowTime;
        rapidPresDropAlertedInWindow = false;
      }

      presWindow.push(row);

      if (
        windWindowStart === null ||
        rowTime - windWindowStart > windWindowDurationMs
      ) {
        windWindow = [];
        windWindowStart = rowTime;
        windWindowShiftAlertedInWindow = false;
      }

      windWindow.push(row);

      if (
        stormWarningStart === null ||
        rowTime - stormWarningStart > stormWarningWindowDurationMs
      ) {
        stormWarningWindow = [];
        stormWarningStart = rowTime;
        stormWarningAlertedInWindow = false;
      }

      stormWarningWindow.push(row);

      if (
        stormApproachStart === null ||
        rowTime - stormApproachStart > stormApproachWindowDurationMs
      ) {
        stormApproachgWindow = [];
        stormApproachStart = rowTime;
        stormApproachAlertedInWindow = false;
      }

      stormApproachgWindow.push(row);

      if (!rapidPresDropAlertedInWindow) {
        const rapidPressureDropAlert =
          await detectPressureRapidDrop(presWindow);
        if (rapidPressureDropAlert) {
          await db.collection("alerts").insertOne(rapidPressureDropAlert);
          rapidPresDropAlertedInWindow = true;
        }
      }

      if (!rapidTempDropAlertedInWindow) {
        const rapidDropAlert = await detectTempRapidDrop(tempWindow);
        if (rapidDropAlert) {
          await db.collection("alerts").insertOne(rapidDropAlert);
          rapidTempDropAlertedInWindow = true;
        }
      }

      if (!windWindowShiftAlertedInWindow) {
        const shiftAlert = await detectWindShift(windWindow);
        if (shiftAlert) {
          await db.collection("alerts").insertOne(shiftAlert);
          windWindowShiftAlertedInWindow = true;
        }
      }

      if (!stormWarningAlertedInWindow) {
        const stormWarningAlert = await detecStormWarning(stormWarningWindow);
        if (row.wind_speed && stormWarningAlert && row.wind_speed > 60) {
          await db.collection("alerts").insertOne(stormWarningAlert);
          stormWarningAlertedInWindow = true;
        }
      }

      if (!stormApproachAlertedInWindow) {
        const stormApproachAlert =
          await detecStormApproach(stormApproachgWindow);
        if (stormApproachAlert) {
          await db.collection("alerts").insertOne(stormApproachAlert);
          stormApproachAlertedInWindow = true;
        }
      }
    }

    const formatDuration = (startTime: Date, endTime: Date) => {
      const totalMinutes = Math.floor(
        (endTime.getTime() - startTime.getTime()) / 60_000
      );
      return `${Math.floor(totalMinutes / 60)} h ${totalMinutes % 60} min`;
    };

    if (activeWindAlert) {
      activeWindAlert.message =
        `${activeWindAlert.code} lasted ${formatDuration(activeWindAlert.startTime, activeWindAlert.endTime)}, ` +
        `peak ${activeWindAlert.peak.value.toFixed(1)} km/h`;
      await db.collection("alerts").insertOne(activeWindAlert);
    }
    if (activeTempAlert) {
      activeTempAlert.message =
        `${activeTempAlert.code} lasted ${formatDuration(activeTempAlert.startTime, activeTempAlert.endTime)}, ` +
        `extreme ${activeTempAlert.peak.value.toFixed(1)} C`;
      await db.collection("alerts").insertOne(activeTempAlert);
    }
    if (activePressureAlert) {
      activePressureAlert.message =
        `${activePressureAlert.code} lasted ${formatDuration(activePressureAlert.startTime, activePressureAlert.endTime)}, ` +
        `extreme ${activePressureAlert.peak.value.toFixed(1)} hPa`;
      await db.collection("alerts").insertOne(activePressureAlert);
    }
    if (activeWaterAlert) {
      activeWaterAlert.message =
        `${activeWaterAlert.code} lasted ${formatDuration(activeWaterAlert.startTime, activeWaterAlert.endTime)}, ` +
        `extreme ${activeWaterAlert.peak.value.toFixed(1)} C`;
      await db.collection("alerts").insertOne(activeWaterAlert);
    }
  } finally {
    await closeDatabaseConnection();
  }
}


