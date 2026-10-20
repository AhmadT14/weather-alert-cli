import { expect, test } from "vitest";
import { evaluateRule } from "../ruleTestHelpers.js";
import type { Reading } from "../../src/types.js";

const row = (air_pres: number | null): Reading => ({
  record_time: new Date("2026-10-18T12:00:00.000Z"),
  air_pres,
  air_temp: 20,
  water_temp: 18,
  wind_dir: 180,
  wind_speed: 20
});

test.each([
  ["PRESSURE_LOW", 979],
  ["PRESSURE_HIGH", 1031]
] as const)(
  "detects %s outside its configured threshold",
  async (code, value) => {
    expect(await evaluateRule(code, [row(value)])).toMatchObject({ code });
  }
);

test.each([
  ["PRESSURE_LOW", 980],
  ["PRESSURE_HIGH", 1030]
] as const)(
  "does not detect %s at its strict boundary",
  async (code, value) => {
    expect(await evaluateRule(code, [row(value)])).toBeNull();
  }
);

test("skips pressure rules when pressure is missing", async () => {
  expect(await evaluateRule("PRESSURE_LOW", [row(null)])).toBeUndefined();
  expect(await evaluateRule("PRESSURE_HIGH", [row(null)])).toBeUndefined();
});
