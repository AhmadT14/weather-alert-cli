import { expect, test } from "vitest";
import { evaluateRule } from "../ruleTestHelpers.js";
import type { Reading } from "../../src/types.js";

const row = (wind_speed: number | null): Reading => ({
  record_time: new Date("2026-10-18T12:00:00.000Z"),
  air_pres: 1013,
  air_temp: 20,
  water_temp: 18,
  wind_dir: 180,
  wind_speed
});

test("detects high wind above its configured threshold", async () => {
  expect(await evaluateRule("WIND_HIGH", [row(81)])).toMatchObject({
    code: "WIND_HIGH",
    severity: "warning"
  });
  expect(await evaluateRule("WIND_HIGH", [row(80)])).toBeNull();
});

test("uses inclusive boundaries for strong wind", async () => {
  expect(await evaluateRule("WIND_STRONG", [row(40)])).toMatchObject({
    code: "WIND_STRONG"
  });
  expect(await evaluateRule("WIND_STRONG", [row(80)])).toMatchObject({
    code: "WIND_STRONG"
  });
  expect(await evaluateRule("WIND_STRONG", [row(81)])).toBeNull();
});

test("detects calm wind below its configured threshold", async () => {
  expect(await evaluateRule("WIND_CALM", [row(1)])).toMatchObject({
    code: "WIND_CALM"
  });
  expect(await evaluateRule("WIND_CALM", [row(2)])).toBeNull();
});

test("skips wind rules when wind speed is missing", async () => {
  expect(await evaluateRule("WIND_HIGH", [row(null)])).toBeUndefined();
  expect(await evaluateRule("WIND_STRONG", [row(null)])).toBeUndefined();
  expect(await evaluateRule("WIND_CALM", [row(null)])).toBeUndefined();
});
