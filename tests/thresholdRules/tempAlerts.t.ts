import { expect, test } from "vitest";
import { evaluateRule } from "../ruleTestHelpers.js";
import type { Reading } from "../../src/types.js";

const row = (air_temp: number | null): Reading => ({
  record_time: new Date("2026-10-18T12:00:00.000Z"),
  air_pres: 1013,
  air_temp,
  water_temp: 18,
  wind_dir: 180,
  wind_speed: 20
});

test.each([
  ["TEMP_EXTREME_COLD", -11],
  ["TEMP_EXTREME_HEAT", 41]
] as const)(
  "detects %s outside its configured threshold",
  async (code, value) => {
    expect(await evaluateRule(code, [row(value)])).toMatchObject({ code });
  }
);

test.each([
  ["TEMP_EXTREME_COLD", -10],
  ["TEMP_EXTREME_HEAT", 40]
] as const)(
  "does not detect %s at its strict boundary",
  async (code, value) => {
    expect(await evaluateRule(code, [row(value)])).toBeNull();
  }
);

test("skips temperature rules when air temperature is missing", async () => {
  expect(await evaluateRule("TEMP_EXTREME_COLD", [row(null)])).toBeUndefined();
  expect(await evaluateRule("TEMP_EXTREME_HEAT", [row(null)])).toBeUndefined();
});
