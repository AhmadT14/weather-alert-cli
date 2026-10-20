import { expect, test } from "vitest";
import { evaluateRule } from "./ruleTestHelpers.js";
import type { Reading } from "../src/types.js";

test("detects wind chill through the shared rule pipeline", async () => {
  const row: Reading = {
    record_time: new Date("2026-10-18T12:00:00.000Z"),
    air_pres: 1013,
    air_temp: -20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 30
  };
  const candidate = await evaluateRule("WIND_CHILL", [row]);

  expect(candidate).toMatchObject({
    code: "WIND_CHILL",
    severity: "advisory",
    time: row.record_time
  });
});

test.each(["air temperature", "wind speed"] as const)(
  "skips wind chill when %s is missing",
  async (missingField) => {
    const row: Reading = {
      record_time: new Date("2026-10-18T12:00:00.000Z"),
      air_pres: 1013,
      air_temp: missingField === "air temperature" ? null : 20,
      water_temp: 18,
      wind_dir: 180,
      wind_speed: missingField === "wind speed" ? null : 30
    };
    const candidate = await evaluateRule("WIND_CHILL", [row]);

    expect(candidate).toBeUndefined();
  }
);
