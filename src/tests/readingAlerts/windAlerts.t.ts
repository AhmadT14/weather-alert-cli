import { expect, test } from "vitest";
import { detectWindAlerts } from "../../readingAlerts/windAlerts.js";
import type { Schema } from "../../parsingData.js";

test.each([
  ["high", 90, "WIND_HIGH", "warning"],
  ["strong", 50, "WIND_STRONG", "advisory"],
  ["calm", 1, "WIND_CALM", "info"]
] as const)(
  "starts a %s wind alert",
  async (_case, windSpeed, code, severity) => {
    const recordTime = new Date("2026-10-18T12:00:00.000Z");
    const row: Schema = {
      record_time: recordTime,
      air_pres: 1013,
      air_temp: 20,
      water_temp: 18,
      wind_dir: 180,
      wind_speed: windSpeed
    };

    const alert = await detectWindAlerts(row, null);

    expect(alert).toMatchObject({
      code,
      severity,
      startTime: recordTime,
      endTime: recordTime,
      readingsCount: 1,
      peak: { field: "wind_speed", value: windSpeed, time: recordTime }
    });
  }
);

test.each([
  ["high threshold belongs to strong wind", 80, "WIND_STRONG"],
  ["strong wind lower threshold", 40, "WIND_STRONG"],
  ["calm threshold is excluded", 2, null],
  ["null wind speed", null, null]
] as const)("handles %s", async (_case, windSpeed, expectedCode) => {
  const row: Schema = {
    record_time: new Date("2026-10-18T12:00:00.000Z"),
    air_pres: 1013,
    air_temp: 20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: windSpeed
  };

  const alert = await detectWindAlerts(row, null);

  if (expectedCode === null) expect(alert).toBeNull();
  else expect(alert).toMatchObject({ code: expectedCode });
});

test("updates an active high wind alert and keeps the highest reading as peak", async () => {
  const startTime = new Date("2026-10-18T12:00:00.000Z");
  const endTime = new Date("2026-10-18T13:00:00.000Z");
  const activeAlert = {
    code: "WIND_HIGH" as const,
    severity: "warning" as const,
    startTime,
    endTime: startTime,
    readingsCount: 1,
    peak: { field: "wind_speed" as const, value: 90, time: startTime },
    message: ""
  };
  const row: Schema = {
    record_time: endTime,
    air_pres: 1013,
    air_temp: 20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 100
  };

  const alert = await detectWindAlerts(row, activeAlert);

  expect(alert).toMatchObject({
    readingsCount: 2,
    endTime,
    peak: { value: 100, time: endTime }
  });
});

test("treats zero wind speed as calm", async () => {
  const row: Schema = {
    record_time: new Date("2026-10-18T12:00:00.000Z"),
    air_pres: 1013,
    air_temp: 20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 0
  };

  const alert = await detectWindAlerts(row, null);

  expect(alert).toMatchObject({
    code: "WIND_CALM",
    peak: { value: 0 }
  });
});
