import { expect, test } from "vitest";
import { evaluateRule } from "../ruleTestHelpers.js";
import type { Reading } from "../../src/types.js";

const row = (water_temp: number | null): Reading => ({
  record_time: new Date("2026-10-18T12:00:00.000Z"),
  air_pres: 1013,
  air_temp: 20,
  water_temp,
  wind_dir: 180,
  wind_speed: 20
});

test.each([
  ["WATER_COLD", 4],
  ["WATER_HOT", 31]
] as const)(
  "detects %s outside its configured threshold",
  async (code, value) => {
    expect(await evaluateRule(code, [row(value)])).toMatchObject({ code });
  }
);

test.each([
  ["WATER_COLD", 5],
  ["WATER_HOT", 30]
] as const)(
  "does not detect %s at its strict boundary",
  async (code, value) => {
    expect(await evaluateRule(code, [row(value)])).toBeNull();
  }
);

test("skips water temperature rules when water temperature is missing", async () => {
  expect(await evaluateRule("WATER_COLD", [row(null)])).toBeUndefined();
  expect(await evaluateRule("WATER_HOT", [row(null)])).toBeUndefined();
});
