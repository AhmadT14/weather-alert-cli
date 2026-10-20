import { expect, test } from "vitest";
import { AlertDetector } from "../src/detection/detector.js";
import { ReadingWindow } from "../src/detection/readingWindow.js";
import type { Rule } from "../src/detection/rules.js";
import type { Reading } from "../src/types.js";

const hour = 60 * 60 * 1000;
const timestamp = (hours: number) => new Date(hours * hour);
const reading = (hours: number, wind: number | null = 20): Reading => ({
  record_time: timestamp(hours),
  air_pres: 1000,
  air_temp: 10,
  water_temp: 10,
  wind_dir: 90,
  wind_speed: wind
});

function windRule(
  code: "WIND_HIGH" | "WIND_STRONG",
  threshold: number,
  max?: number
): Rule {
  return {
    code,
    severity: code === "WIND_HIGH" ? "warning" : "advisory",
    requires: ["wind_speed"],
    peakField: "wind_speed",
    lookbackMs: 0,
    evaluate: (row) => {
      const value = row.wind_speed;
      if (value === null) return undefined;
      const matches = value > threshold && (max === undefined || value <= max);
      return matches
        ? {
            code,
            severity: code === "WIND_HIGH" ? "warning" : "advisory",
            time: row.record_time,
            peak: { field: "wind_speed", value, time: row.record_time },
            peakMode: "max",
            description: `${code} conditions`,
            peakLabel: "peak",
            unit: "km/h"
          }
        : null;
    }
  };
}

test("closes an event on the first nonmatching reading", () => {
  const detector = new AlertDetector([windRule("WIND_HIGH", 10)], timestamp(0));
  expect(detector.processReading(reading(0))).toEqual([]);
  const [closed] = detector.processReading(reading(1, 5));
  expect(closed).toMatchObject({
    startTime: timestamp(0),
    endTime: timestamp(0),
    readingsCount: 1
  });
  expect(detector.finish()).toEqual([]);
});

test("closes events across gaps greater than two hours", () => {
  const detector = new AlertDetector([windRule("WIND_HIGH", 10)], timestamp(0));
  detector.processReading(reading(0));
  const [closed] = detector.processReading(reading(3));
  expect(closed).toMatchObject({
    startTime: timestamp(0),
    endTime: timestamp(0)
  });
  expect(detector.finish()[0]).toMatchObject({
    startTime: timestamp(3),
    endTime: timestamp(3)
  });
});

test("a null required field does not break an active event", () => {
  const detector = new AlertDetector([windRule("WIND_HIGH", 10)], timestamp(0));
  detector.processReading(reading(0));
  expect(detector.processReading(reading(1, null))).toEqual([]);
  expect(detector.finish()[0]).toMatchObject({
    readingsCount: 1,
    endTime: timestamp(0)
  });
});

test("transitions from STRONG to HIGH by closing and opening the respective events", () => {
  const detector = new AlertDetector(
    [windRule("WIND_STRONG", 40, 80), windRule("WIND_HIGH", 80)],
    timestamp(0)
  );
  detector.processReading(reading(0, 50));
  const transition = detector.processReading(reading(1, 90));
  expect(transition).toHaveLength(1);
  expect(transition[0]).toMatchObject({
    code: "WIND_STRONG",
    endTime: timestamp(0)
  });
  const finished = detector.finish();
  expect(finished).toHaveLength(1);
  expect(finished[0]).toMatchObject({
    code: "WIND_HIGH",
    startTime: timestamp(1)
  });
});

test("includes the lookback cutoff and excludes readings beyond the window", () => {
  const window = new ReadingWindow(2 * hour);
  window.push(reading(0));
  window.push(reading(1));
  const visited: Date[] = [];
  window.forEachPrevious(reading(2), 2 * hour, (row) =>
    visited.push(row.record_time)
  );
  expect(visited).toEqual([timestamp(0), timestamp(1)]);

  const beyond = new ReadingWindow(2 * hour);
  beyond.push(reading(0));
  beyond.push(reading(1));
  const nextVisited: Date[] = [];
  beyond.forEachPrevious(reading(2 + 1 / hour), 2 * hour, (row) =>
    nextVisited.push(row.record_time)
  );
  expect(nextVisited).toEqual([]);
});
