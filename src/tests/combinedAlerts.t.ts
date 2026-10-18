import { expect, test } from "vitest";
import { detectAlert as detectHurricane } from "../CombinedAlerts/hurricaneConditions.js";
import { detectAlert as detectStormApproaching } from "../CombinedAlerts/stormApproaching.js";
import { detectAlert as detectStormWarning } from "../CombinedAlerts/stormWarning.js";
import type { Schema } from "../parsingData.js";

test("detects hurricane conditions when pressure is low and wind is strong", async () => {
  const row: Schema = {
    record_time: new Date("2026-10-18T12:00:00.000Z"),
    air_pres: 960,
    air_temp: 20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 130
  };
  const alert = await detectHurricane(row);

  expect(alert).toMatchObject({
    code: "HURRICANE_CONDITIONS",
    severity: "warning",
    alertTime: row.record_time
  });
});

test.each([
  ["pressure equals its threshold", 970, 130],
  ["wind equals its threshold", 960, 120]
] as const)(
  "does not detect hurricane conditions when %s",
  async (_case, airPres, windSpeed) => {
    const row: Schema = {
      record_time: new Date("2026-10-18T12:00:00.000Z"),
      air_pres: airPres,
      air_temp: 20,
      water_temp: 18,
      wind_dir: 180,
      wind_speed: windSpeed
    };
    const alert = await detectHurricane(row);

    expect(alert).toBeNull();
  }
);

test("detects a storm warning after the configured pressure drop", async () => {
  const first: Schema = {
    record_time: new Date("2026-10-18T12:00:00.000Z"),
    air_pres: 1015,
    air_temp: 20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 20
  };
  const current: Schema = {
    record_time: new Date("2026-10-18T13:00:00.000Z"),
    air_pres: 1010,
    air_temp: 20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 20
  };
  const alert = await detectStormWarning([first, current]);

  expect(alert).toMatchObject({
    code: "STORM_WARNING",
    severity: "warning",
    readingsCount: 2,
    peak: { field: "air_pres", value: 1015, time: first.record_time },
    alertTime: current.record_time
  });
});

test("detects an approaching storm when pressure drops and wind rises", async () => {
  const earlier: Schema = {
    record_time: new Date("2026-10-18T12:00:00.000Z"),
    air_pres: 1015,
    air_temp: 20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 20
  };
  const current: Schema = {
    record_time: new Date("2026-10-18T13:00:00.000Z"),
    air_pres: 1010,
    air_temp: 20,
    water_temp: 18,
    wind_dir: 180,
    wind_speed: 45
  };
  const alert = await detectStormApproaching([earlier, current]);

  expect(alert).toMatchObject({
    code: "STORM_APPROACHING",
    severity: "advisory",
    readingsCount: 2,
    peak: { field: "wind_speed", value: 20, time: earlier.record_time },
    alertTime: current.record_time
  });
});

test("does not detect an approaching storm above its wind speed cap", async () => {
  const rows: Schema[] = [
    {
      record_time: new Date("2026-10-18T12:00:00.000Z"),
      air_pres: 1015,
      air_temp: 20,
      water_temp: 18,
      wind_dir: 180,
      wind_speed: 20
    },
    {
      record_time: new Date("2026-10-18T13:00:00.000Z"),
      air_pres: 1010,
      air_temp: 20,
      water_temp: 18,
      wind_dir: 180,
      wind_speed: 61
    }
  ];
  const alert = await detectStormApproaching(rows);

  expect(alert).toBeNull();
});
