import { expect, test } from "vitest";
import { detectPressureAlerts } from "../../readingAlerts/pressureAlerts.js";
import type { Schema } from "../../parsingData.js";

test.each([
  ["low pressure", 970, "PRESSURE_LOW"],
  ["high pressure", 1040, "PRESSURE_HIGH"]
] as const)("starts a %s alert", async (_case, airPres, code) => {
  const recordTime = new Date("2026-10-18T12:00:00.000Z");
  const row: Schema = {
    record_time: recordTime,
    air_pres: airPres,
    air_temp: 20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 20
  };

  const alert = await detectPressureAlerts(row, null);

  expect(alert).toMatchObject({
    code,
    startTime: recordTime,
    endTime: recordTime,
    readingsCount: 1,
    peak: { field: "air_pres", value: airPres, time: recordTime }
  });
});

test.each([980, 1030])(
  "does not alert at pressure threshold %s",
  async (airPres) => {
    const row: Schema = {
      record_time: new Date("2026-10-18T12:00:00.000Z"),
      air_pres: airPres,
      air_temp: 20,
      water_temp: 18,
      wind_dir: 180,
      wind_speed: 20
    };

    const alert = await detectPressureAlerts(row, null);

    expect(alert).toBeNull();
  }
);

test("updates an active low pressure alert and keeps the lowest reading as peak", async () => {
  const startTime = new Date("2026-10-18T12:00:00.000Z");
  const endTime = new Date("2026-10-18T13:00:00.000Z");
  const activeAlert = {
    code: "PRESSURE_LOW" as const,
    severity: "advisory" as const,
    startTime,
    endTime: startTime,
    readingsCount: 1,
    peak: { field: "air_pres" as const, value: 970, time: startTime },
    message: ""
  };
  const row: Schema = {
    record_time: endTime,
    air_pres: 960,
    air_temp: 20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 20
  };

  const alert = await detectPressureAlerts(row, activeAlert);

  expect(alert).toMatchObject({
    readingsCount: 2,
    endTime,
    peak: { value: 960, time: endTime }
  });
});
