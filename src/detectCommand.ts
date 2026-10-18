//all alerts together
import { z } from "zod";
import { loadAlertsConfig } from "./config/loadAlertsConfig.js";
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
  STORM_WARNING: z.object({
    minExclusive: z.number(),
    duration: z.number().int().positive()
  }),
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

  const config = await loadAlertsConfig(WindowDurationConfigSchema);

  let activeWindAlert = null;
  let activeTempAlert = null;
  let activePressureAlert = null;
  let activeWaterAlert = null;

  let tempWindow: Schema[] = [];
  let presWindow: Schema[] = [];
  let windWindow: Schema[] = [];
  let stormWarningWindow: Schema[] = [];
  let stormApproachgWindow: Schema[] = [];

  let rapidTempDropAlertedInWindow = false;
  let rapidPresDropAlertedInWindow = false;
  let windWindowShiftAlertedInWindow = false;
  let stormWarningAlertedInWindow = false;
  let stormApproachAlertedInWindow = false;
  let windChillAlertedInEvent = false;
  let hurricaneAlertedInEvent = false;
  let previousReadingTime: Date | null = null;

  const millisecondsPerHour = 60 * 60 * 1000;
  const maximumReadingGapMs = 2 * millisecondsPerHour;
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
      const rowTime = row.record_time.getTime();
      const gapExceeded =
        previousReadingTime !== null &&
        rowTime - previousReadingTime.getTime() > maximumReadingGapMs;

      if (gapExceeded) {
        tempWindow = [];
        presWindow = [];
        windWindow = [];
        stormWarningWindow = [];
        stormApproachgWindow = [];
        rapidTempDropAlertedInWindow = false;
        rapidPresDropAlertedInWindow = false;
        windWindowShiftAlertedInWindow = false;
        stormWarningAlertedInWindow = false;
        stormApproachAlertedInWindow = false;
        windChillAlertedInEvent = false;
        hurricaneAlertedInEvent = false;
      }

      activeWindAlert = await detectWindAlerts(
        row,
        activeWindAlert,
        gapExceeded
      );
      activeTempAlert = await detectTempAlerts(
        row,
        activeTempAlert,
        gapExceeded
      );
      activePressureAlert = await detectPressureAlerts(
        row,
        activePressureAlert,
        gapExceeded
      );
      activeWaterAlert = await detectWaterAlerts(
        row,
        activeWaterAlert,
        gapExceeded
      );
      const hurricaneAlert = await detecthurricane(row);
      if (hurricaneAlert) {
        if (!hurricaneAlertedInEvent) {
          await db.collection("alerts").insertOne(hurricaneAlert);
          hurricaneAlertedInEvent = true;
        }
      } else if (row.air_pres !== null && row.wind_speed !== null) {
        hurricaneAlertedInEvent = false;
      }

      const windChillAlert = await detectWindChill(row);
      if (windChillAlert) {
        if (!windChillAlertedInEvent) {
          await db.collection("alerts").insertOne(windChillAlert);
          windChillAlertedInEvent = true;
        }
      } else if (row.air_temp !== null && row.wind_speed !== null) {
        windChillAlertedInEvent = false;
      }

      tempWindow = tempWindow.filter(
        (reading) =>
          rowTime - reading.record_time.getTime() <= tempWindowDurationMs
      );
      tempWindow.push(row);
      presWindow = presWindow.filter(
        (reading) =>
          rowTime - reading.record_time.getTime() <= pressureWindowDurationMs
      );
      presWindow.push(row);
      windWindow = windWindow.filter(
        (reading) =>
          rowTime - reading.record_time.getTime() <= windWindowDurationMs
      );
      windWindow.push(row);
      stormWarningWindow = stormWarningWindow.filter(
        (reading) =>
          rowTime - reading.record_time.getTime() <=
          stormWarningWindowDurationMs
      );
      stormWarningWindow.push(row);
      stormApproachgWindow = stormApproachgWindow.filter(
        (reading) =>
          rowTime - reading.record_time.getTime() <=
          stormApproachWindowDurationMs
      );
      stormApproachgWindow.push(row);

      const rapidPressureDropAlert = await detectPressureRapidDrop(presWindow);
      if (rapidPressureDropAlert) {
        if (!rapidPresDropAlertedInWindow) {
          await db.collection("alerts").insertOne(rapidPressureDropAlert);
          rapidPresDropAlertedInWindow = true;
        }
      } else if (row.air_pres !== null) {
        rapidPresDropAlertedInWindow = false;
      }

      const rapidDropAlert = await detectTempRapidDrop(tempWindow);
      if (rapidDropAlert) {
        if (!rapidTempDropAlertedInWindow) {
          await db.collection("alerts").insertOne(rapidDropAlert);
          rapidTempDropAlertedInWindow = true;
        }
      } else if (row.air_temp !== null) {
        rapidTempDropAlertedInWindow = false;
      }

      const shiftAlert = await detectWindShift(windWindow);
      if (shiftAlert) {
        if (!windWindowShiftAlertedInWindow) {
          await db.collection("alerts").insertOne(shiftAlert);
          windWindowShiftAlertedInWindow = true;
        }
      } else if (row.wind_dir !== null) {
        windWindowShiftAlertedInWindow = false;
      }

      const stormWarningAlert = await detecStormWarning(stormWarningWindow);
      if (row.air_pres !== null && row.wind_speed !== null) {
        if (
          stormWarningAlert &&
          row.wind_speed > config.STORM_WARNING.minExclusive
        ) {
          if (!stormWarningAlertedInWindow) {
            await db.collection("alerts").insertOne(stormWarningAlert);
            stormWarningAlertedInWindow = true;
          }
        } else {
          stormWarningAlertedInWindow = false;
        }
      }

      const stormApproachAlert = await detecStormApproach(stormApproachgWindow);
      if (stormApproachAlert) {
        if (!stormApproachAlertedInWindow) {
          await db.collection("alerts").insertOne(stormApproachAlert);
          stormApproachAlertedInWindow = true;
        }
      } else if (row.air_pres !== null && row.wind_speed !== null) {
        stormApproachAlertedInWindow = false;
      }

      previousReadingTime = row.record_time;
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
