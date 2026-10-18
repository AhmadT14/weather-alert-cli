import { expect, test } from "vitest";
import { detectTempAlerts } from "../../readingAlerts/tempAlerts.js";
import type { Schema } from "../../parsingData.js";

test.each([
  ["extreme cold", -15, "TEMP_EXTREME_COLD"],
  ["extreme heat", 55, "TEMP_EXTREME_HEAT"]
] as const)("starts a %s alert", async (_case, airTemp, code) => {
  const recordTime = new Date("2026-10-18T12:00:00.000Z");
  const row: Schema = {
    record_time: recordTime,
    air_pres: 1013,
    air_temp: airTemp,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 20
  };

  const alert = await detectTempAlerts(row, null);

  expect(alert).toMatchObject({
    code,
    severity: "warning",
    startTime: recordTime,
    endTime: recordTime,
    readingsCount: 1,
    peak: { field: "air_temp", value: airTemp, time: recordTime }
  });
});

test.each([
  ["cold threshold", -10],
  ["heat threshold", 40],
  ["null temperature", null]
])("does not start a temperature alert at %s", async (_case, airTemp) => {
  const row: Schema = {
    record_time: new Date("2026-10-18T12:00:00.000Z"),
    air_pres: 1013,
    air_temp: airTemp,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 20
  };

  const alert = await detectTempAlerts(row, null);

  expect(alert).toBeNull();
});

test("updates an active cold alert and keeps the lowest reading as peak", async () => {
  const startTime = new Date("2026-10-18T12:00:00.000Z");
  const endTime = new Date("2026-10-18T13:00:00.000Z");
  const activeAlert = {
    code: "TEMP_EXTREME_COLD" as const,
    severity: "warning" as const,
    startTime,
    endTime: startTime,
    readingsCount: 1,
    peak: { field: "air_temp" as const, value: -15, time: startTime },
    message: ""
  };
  const row: Schema = {
    record_time: endTime,
    air_pres: 1013,
    air_temp: -20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 20
  };

  const alert = await detectTempAlerts(row, activeAlert);

  expect(alert).toMatchObject({
    readingsCount: 2,
    endTime,
    peak: { value: -20, time: endTime }
  });
});
