import { expect, test } from "vitest";
import { detectWaterAlerts } from "../../readingAlerts/waterAlerts.js";
import type { Schema } from "../../parsingData.js";

test.each([
  ["cold", 3, "WATER_COLD"],
  ["hot", 35, "WATER_HOT"]
] as const)("starts a %s water alert", async (_case, waterTemp, code) => {
  const recordTime = new Date("2026-10-18T12:00:00.000Z");
  const row: Schema = {
    record_time: recordTime,
    air_pres: 1013,
    air_temp: 20,
    water_temp: waterTemp,
    wind_dir: 180,
    wind_speed: 20
  };

  const alert = await detectWaterAlerts(row, null);

  expect(alert).toMatchObject({
    code,
    severity: "advisory",
    startTime: recordTime,
    endTime: recordTime,
    readingsCount: 1,
    peak: { field: "water_temp", value: waterTemp, time: recordTime }
  });
});

test.each([
  ["cold threshold", 5],
  ["hot threshold", 30],
  ["null water temperature", null]
])("does not start a water alert at %s", async (_case, waterTemp) => {
  const row: Schema = {
    record_time: new Date("2026-10-18T12:00:00.000Z"),
    air_pres: 1013,
    air_temp: 20,
    water_temp: waterTemp,
    wind_dir: 180,
    wind_speed: 20
  };

  const alert = await detectWaterAlerts(row, null);

  expect(alert).toBeNull();
});

test("updates an active hot water alert and keeps the highest reading as peak", async () => {
  const startTime = new Date("2026-10-18T12:00:00.000Z");
  const endTime = new Date("2026-10-18T13:00:00.000Z");
  const activeAlert = {
    code: "WATER_HOT" as const,
    severity: "advisory" as const,
    startTime,
    endTime: startTime,
    readingsCount: 1,
    peak: { field: "water_temp" as const, value: 32, time: startTime },
    message: ""
  };
  const row: Schema = {
    record_time: endTime,
    air_pres: 1013,
    air_temp: 20,
    water_temp: 35,
    wind_dir: 180,
    wind_speed: 20
  };

  const alert = await detectWaterAlerts(row, activeAlert);

  expect(alert).toMatchObject({
    readingsCount: 2,
    endTime,
    peak: { value: 35, time: endTime }
  });
});

test("treats zero water temperature as a cold reading", async () => {
  const row: Schema = {
    record_time: new Date("2026-10-18T12:00:00.000Z"),
    air_pres: 1013,
    air_temp: 20,
    water_temp: 0,
    wind_dir: 180,
    wind_speed: 20
  };

  const alert = await detectWaterAlerts(row, null);

  expect(alert).toMatchObject({
    code: "WATER_COLD",
    peak: { value: 0 }
  });
});
