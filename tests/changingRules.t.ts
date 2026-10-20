import { expect, test } from "vitest";
import { evaluateRule } from "./ruleTestHelpers.js";
import type { Reading } from "../src/types.js";

const firstTime = new Date("2026-10-18T12:00:00.000Z");
const nextTime = new Date("2026-10-18T13:00:00.000Z");

function reading(
  record_time: Date,
  changes: Partial<Omit<Reading, "record_time">> = {}
): Reading {
  return {
    record_time,
    air_pres: 1013,
    air_temp: 20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 20,
    ...changes
  };
}

test.each([
  ["temperature", "TEMP_RAPID_DROP", { air_temp: 9 }],
  ["pressure", "PRESSURE_RAPID_DROP", { air_pres: 1003 }]
] as const)(
  "detects a rapid %s drop through shared rules",
  async (_label, code, change) => {
    const earlier = reading(
      firstTime,
      code === "TEMP_RAPID_DROP" ? { air_temp: 20 } : { air_pres: 1010 }
    );
    const current = reading(nextTime, change);
    const candidate = await evaluateRule(code, [earlier, current]);

    expect(candidate).toMatchObject({ code, time: nextTime });
  }
);

test("detects a wind direction shift across north through shared rules", async () => {
  const candidate = await evaluateRule("WIND_DIR_SHIFT", [
    reading(firstTime, { wind_dir: 350 }),
    reading(nextTime, { wind_dir: 81 })
  ]);

  expect(candidate).toMatchObject({
    code: "WIND_DIR_SHIFT",
    time: nextTime,
    peak: { field: "wind_direction_shift", value: 91 }
  });
});
