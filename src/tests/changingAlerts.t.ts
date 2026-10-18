import { expect, test } from "vitest";
import { detectAlert as detectPressureRapidDrop } from "../changingAlerts/pressureRapidDrop.js";
import { detectAlert as detectTempRapidDrop } from "../changingAlerts/tempRapidDrop.js";
import { detectAlert as detectWindDirShift } from "../changingAlerts/windDirShift.js";
import type { Schema } from "../parsingData.js";

const firstTime = new Date("2026-10-18T12:00:00.000Z");
const nextTime = new Date("2026-10-18T13:00:00.000Z");

test.each([
  [
    "temperature",
    detectTempRapidDrop,
    [
      {
        record_time: firstTime,
        air_pres: 1013,
        air_temp: 20,
        water_temp: 18,
        wind_dir: 180,
        wind_speed: 20
      },
      {
        record_time: nextTime,
        air_pres: 1013,
        air_temp: 9,
        water_temp: 18,
        wind_dir: 180,
        wind_speed: 20
      }
    ],
    "TEMP_RAPID_DROP"
  ],
  [
    "pressure",
    detectPressureRapidDrop,
    [
      {
        record_time: firstTime,
        air_pres: 1010,
        air_temp: 20,
        water_temp: 18,
        wind_dir: 180,
        wind_speed: 20
      },
      {
        record_time: nextTime,
        air_pres: 1003,
        air_temp: 20,
        water_temp: 18,
        wind_dir: 180,
        wind_speed: 20
      }
    ],
    "PRESSURE_RAPID_DROP"
  ]
] as const)("detects a rapid %s drop", async (_name, detect, rows, code) => {
  const alert = await detect([...rows]);

  expect(alert).toMatchObject({
    code,
    readingsCount: 2,
    alertTime: rows[1]?.record_time
  });
});

test("does not report a rapid temperature drop at the configured threshold", async () => {
  const rows: Schema[] = [
    {
      record_time: firstTime,
      air_pres: 1013,
      air_temp: 20,
      water_temp: 18,
      wind_dir: 180,
      wind_speed: 20
    },
    {
      record_time: nextTime,
      air_pres: 1013,
      air_temp: 10,
      water_temp: 18,
      wind_dir: 180,
      wind_speed: 20
    }
  ];
  const alert = await detectTempRapidDrop(rows);

  expect(alert).toBeNull();
});

test("detects a wind direction shift across north", async () => {
  const earlier: Schema = {
    record_time: firstTime,
    air_pres: 1013,
    air_temp: 20,
    water_temp: 18,
    wind_dir: 350,
    wind_speed: 20
  };
  const current: Schema = {
    record_time: nextTime,
    air_pres: 1013,
    air_temp: 20,
    water_temp: 18,
    wind_dir: 81,
    wind_speed: 20
  };
  const alert = await detectWindDirShift([earlier, current]);

  expect(alert).toMatchObject({
    code: "WIND_DIR_SHIFT",
    readingsCount: 2,
    peak: { field: "wind_dir", value: 350, time: earlier.record_time },
    alertTime: current.record_time
  });
});

test("does not report a wind direction change at the configured threshold", async () => {
  const rows: Schema[] = [
    {
      record_time: firstTime,
      air_pres: 1013,
      air_temp: 20,
      water_temp: 18,
      wind_dir: 0,
      wind_speed: 20
    },
    {
      record_time: nextTime,
      air_pres: 1013,
      air_temp: 20,
      water_temp: 18,
      wind_dir: 90,
      wind_speed: 20
    }
  ];
  const alert = await detectWindDirShift(rows);

  expect(alert).toBeNull();
});
