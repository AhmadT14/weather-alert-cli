import { expect, test } from "vitest";
import { formula as detectWindChill } from "../calculatedAlerts/windChill.js";
import type { Schema } from "../parsingData.js";

test("detects wind chill when the calculated chill is below the threshold", async () => {
  const row: Schema = {
    record_time: new Date("2026-10-18T12:00:00.000Z"),
    air_pres: 1013,
    air_temp: -20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 30
  };
  const alert = await detectWindChill(row);

  expect(alert).toMatchObject({
    code: "WIND_CHILL",
    severity: "advisory",
    alertTime: row.record_time
  });
});

test.each(["air temperature", "wind speed"] as const)(
  "skips wind chill when %s is missing",
  async (missingField) => {
    const row: Schema = {
      record_time: new Date("2026-10-18T12:00:00.000Z"),
      air_pres: 1013,
      air_temp: missingField === "air temperature" ? null : 20,
      water_temp: 18,
      wind_dir: 180,
      wind_speed: missingField === "wind speed" ? null : 30
    };
    const alert = await detectWindChill(row);

    expect(alert).toBeNull();
  }
);
