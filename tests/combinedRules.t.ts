import { expect, test } from "vitest";
import { evaluateRule } from "./ruleTestHelpers.js";
import type { Reading } from "../src/types.js";

const time = (hour: number) =>
  new Date(`2026-10-18T${String(hour).padStart(2, "0")}:00:00.000Z`);

function reading(
  hour: number,
  changes: Partial<Omit<Reading, "record_time">> = {}
): Reading {
  return {
    record_time: time(hour),
    air_pres: 1015,
    air_temp: 20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 20,
    ...changes
  };
}

test("evaluates hurricane conditions through shared rules", async () => {
  const row = reading(12, { air_pres: 960, wind_speed: 130 });
  expect(await evaluateRule("HURRICANE_CONDITIONS", [row])).toMatchObject({
    code: "HURRICANE_CONDITIONS",
    severity: "warning",
    time: row.record_time
  });
});

test("evaluates storm warning from pressure drop and high wind", async () => {
  const current = reading(13, { air_pres: 1010, wind_speed: 61 });
  expect(
    await evaluateRule("STORM_WARNING", [reading(12), current])
  ).toMatchObject({
    code: "STORM_WARNING",
    time: current.record_time,
    peak: { field: "pressure_drop", value: 5 }
  });
});

test("evaluates approaching storm from falling pressure and rising wind", async () => {
  const current = reading(13, { air_pres: 1010, wind_speed: 45 });
  expect(
    await evaluateRule("STORM_APPROACHING", [reading(12), current])
  ).toMatchObject({
    code: "STORM_APPROACHING",
    severity: "advisory",
    time: current.record_time,
    peak: { field: "wind_speed", value: 45 }
  });
});
