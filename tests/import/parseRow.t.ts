import { expect, test } from "vitest";
import { ImportStats } from "../../src/import/importStats.js";
import { parseRow } from "../../src/import/parseRow.js";

const timestamp = "2026-10-18T12:00:00Z";

function csvRow(changes: Record<string, unknown> = {}) {
  return {
    record_time: timestamp,
    air_pres: "1013",
    air_temp: "20",
    water_temp: "18",
    wind_dir: "180",
    wind_speed: "5",
    ...changes
  };
}

test.each(["air_temp", "wind_speed", "air_pres"] as const)(
  "parses an empty %s as null and counts it as empty",
  (field) => {
    const parsed = parseRow(csvRow({ [field]: "  " }));

    expect(parsed.reading?.[field]).toBeNull();
    expect(parsed.issues[field]).toBe("empty");
  }
);

test("classifies empty, nonnumeric, and out-of-range values separately", () => {
  const stats = new ImportStats();
  const parsed = parseRow(
    csvRow({ air_temp: "", wind_speed: "not-a-number", air_pres: "700" })
  );

  expect(parsed.reading).toMatchObject({
    air_temp: null,
    wind_speed: null,
    air_pres: null
  });
  expect(parsed.issues).toEqual({
    air_temp: "empty",
    wind_speed: "non-numeric",
    air_pres: "out-of-range"
  });

  stats.record(parsed);
  const report = stats.report("0.0");
  expect(report).toContain("Empty values ......... air_temp: 1");
  expect(report).toContain("Non-numeric values ... wind_speed: 1");
  expect(report).toContain("Out-of-range values .. air_pres: 1");
});

test("empty pressure is not reported as an out-of-range value", () => {
  const stats = new ImportStats();
  const parsed = parseRow(csvRow({ air_pres: "" }));

  expect(parsed.reading?.air_pres).toBeNull();
  expect(parsed.issues.air_pres).toBe("empty");
  stats.record(parsed);
  expect(stats.report("0.0")).toContain("Out-of-range values .. None");
});
