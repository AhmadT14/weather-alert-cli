import type { AlertCandidate, AlertSignals } from "./eventTracker.js";
import type { AlertsConfig } from "../config.js";
import type { ReadingWindow } from "./readingWindow.js";
import type { Reading } from "../types.js";
import type { AlertCode } from "../types.js";
import type { NumericField, Rule } from "./rules.js";
export type { NumericField, Rule } from "./rules.js";

type Result = AlertCandidate | null | undefined;
type Selector = (reading: Reading) => number | null;
const millisecondsPerHour = 60 * 60 * 1000;
const ruleDescriptions = {
  above: (subject: string, value: number, unit: string) =>
    `${subject} above ${String(value)} ${unit}`,
  below: (subject: string, value: number, unit: string) =>
    `${subject} below ${String(value)} ${unit}`,
  between: (subject: string, minimum: number, maximum: number, unit: string) =>
    `${subject} from ${String(minimum)} to ${String(maximum)} ${unit}`,
  drop: (subject: string, value: number, unit: string) =>
    `${subject} dropped more than ${String(value)} ${unit}`,
  windDirectionShift: (value: number) =>
    `Wind direction shifted more than ${String(value)} degrees`,
  windChill: (value: number) => `Wind chill below ${String(value)} C`,
  hurricane: (pressure: number) =>
    `Hurricane conditions: pressure ${pressure.toFixed(1)} hPa`,
  stormWarning: "Storm warning conditions",
  stormApproaching: "Storm approaching conditions"
};

function makeCandidate(
  code: AlertCode,
  severity: AlertCandidate["severity"],
  reading: Reading,
  field: string,
  value: number,
  peakMode: AlertCandidate["peakMode"],
  description: string,
  peakLabel: string,
  unit: string,
  peakTime = reading.record_time
): AlertCandidate {
  return {
    code,
    severity,
    time: reading.record_time,
    peak: { field, value, time: peakTime },
    peakMode,
    description,
    peakLabel,
    unit
  };
}

function above(
  code: AlertCode,
  field: NumericField,
  limit: number,
  severity: AlertCandidate["severity"],
  description: string,
  peakLabel: string,
  unit: string,
  select: Selector
): Rule {
  return {
    code,
    severity,
    requires: [field],
    peakField: field,
    lookbackMs: 0,
    evaluate: (reading) => {
      const value = select(reading);
      if (value === null) return undefined;
      return value > limit
        ? makeCandidate(
            code,
            severity,
            reading,
            field,
            value,
            "max",
            description,
            peakLabel,
            unit
          )
        : null;
    }
  };
}

function below(
  code: AlertCode,
  field: NumericField,
  limit: number,
  severity: AlertCandidate["severity"],
  description: string,
  peakLabel: string,
  unit: string,
  select: Selector
): Rule {
  return {
    code,
    severity,
    requires: [field],
    peakField: field,
    lookbackMs: 0,
    evaluate: (reading) => {
      const value = select(reading);
      if (value === null) return undefined;
      return value < limit
        ? makeCandidate(
            code,
            severity,
            reading,
            field,
            value,
            "min",
            description,
            peakLabel,
            unit
          )
        : null;
    }
  };
}

function between(
  code: AlertCode,
  field: NumericField,
  minimum: number,
  maximum: number,
  severity: AlertCandidate["severity"],
  description: string,
  peakLabel: string,
  unit: string,
  select: Selector
): Rule {
  return {
    code,
    severity,
    requires: [field],
    peakField: field,
    lookbackMs: 0,
    evaluate: (reading) => {
      const value = select(reading);
      if (value === null) return undefined;
      return value >= minimum && value <= maximum
        ? makeCandidate(
            code,
            severity,
            reading,
            field,
            value,
            "max",
            description,
            peakLabel,
            unit
          )
        : null;
    }
  };
}

function droppedBy(
  code: "TEMP_RAPID_DROP" | "PRESSURE_RAPID_DROP",
  field: "air_temp" | "air_pres",
  threshold: number,
  severity: AlertCandidate["severity"],
  description: string,
  unit: string,
  durationHours: number,
  select: Selector
): Rule {
  const lookbackMs = durationHours * millisecondsPerHour;
  return {
    code,
    severity,
    requires: [field],
    peakField: field === "air_temp" ? "temperature_drop" : "pressure_drop",
    lookbackMs,
    evaluate: (reading, history) => {
      const current = select(reading);
      if (current === null) return undefined;
      const highestEarlier: { value: number | null } = { value: null };
      history.forEachPrevious(reading, lookbackMs, (item) => {
        const value = select(item);
        if (
          value !== null &&
          (highestEarlier.value === null || value > highestEarlier.value)
        ) {
          highestEarlier.value = value;
        }
      });
      if (highestEarlier.value === null) return undefined;
      const drop = highestEarlier.value - current;
      return drop > threshold
        ? makeCandidate(
            code,
            severity,
            reading,
            `${field === "air_temp" ? "temperature" : "pressure"}_drop`,
            drop,
            "max",
            description,
            "largest drop",
            unit
          )
        : null;
    }
  };
}

function shortestAngleDifference(first: number, second: number): number {
  const difference = Math.abs(first - second);
  return Math.min(difference, 360 - difference);
}

function stormWarningRule(config: AlertsConfig["STORM_WARNING"]): Rule {
  return {
    code: "STORM_WARNING",
    severity: config.severity,
    requires: ["air_pres", "wind_speed"],
    peakField: "pressure_drop",
    lookbackMs: config.duration * millisecondsPerHour,
    evaluate: (reading, history) => {
      const pressure = reading.air_pres;
      const wind = reading.wind_speed;
      if (pressure === null || wind === null) return undefined;

      const highestPressure: { value: number | null } = { value: null };
      history.forEachPrevious(
        reading,
        config.duration * millisecondsPerHour,
        (row) => {
          if (
            row.air_pres !== null &&
            (highestPressure.value === null ||
              row.air_pres > highestPressure.value)
          ) {
            highestPressure.value = row.air_pres;
          }
        }
      );
      if (highestPressure.value === null) return undefined;

      const pressureDrop = highestPressure.value - pressure;
      if (
        pressureDrop <= config.pressureDropAbove ||
        wind <= config.windAbove
      ) {
        return null;
      }
      return makeCandidate(
        "STORM_WARNING",
        config.severity,
        reading,
        "pressure_drop",
        pressureDrop,
        "max",
        ruleDescriptions.stormWarning,
        "largest pressure drop",
        "hPa"
      );
    }
  };
}

function stormApproachingRule(config: AlertsConfig["STORM_APPROACHING"]): Rule {
  return {
    code: "STORM_APPROACHING",
    severity: config.severity,
    requires: ["air_pres", "wind_speed"],
    peakField: "wind_speed",
    lookbackMs: config.duration * millisecondsPerHour,
    evaluate: (reading, history) => {
      const pressure = reading.air_pres;
      const wind = reading.wind_speed;
      if (pressure === null || wind === null) return undefined;

      const highestPressure: { value: number | null } = { value: null };
      const lowestWind: { value: number | null } = { value: null };
      history.forEachPrevious(
        reading,
        config.duration * millisecondsPerHour,
        (row) => {
          if (
            row.air_pres !== null &&
            (highestPressure.value === null ||
              row.air_pres > highestPressure.value)
          ) {
            highestPressure.value = row.air_pres;
          }
          if (
            row.wind_speed !== null &&
            (lowestWind.value === null || row.wind_speed < lowestWind.value)
          ) {
            lowestWind.value = row.wind_speed;
          }
        }
      );
      if (highestPressure.value === null || lowestWind.value === null)
        return undefined;

      const pressureDrop = highestPressure.value - pressure;
      const windIncrease = wind - lowestWind.value;
      if (
        pressureDrop <= config.pressureDropAbove ||
        windIncrease <= config.windIncreaseAbove ||
        wind > config.windAtMost
      ) {
        return null;
      }
      return makeCandidate(
        "STORM_APPROACHING",
        config.severity,
        reading,
        "wind_speed",
        wind,
        "max",
        ruleDescriptions.stormApproaching,
        "highest wind speed",
        "km/h"
      );
    }
  };
}

function windDirectionShiftRule(config: AlertsConfig["WIND_DIR_SHIFT"]): Rule {
  const lookbackMs = config.duration * millisecondsPerHour;
  return {
    code: "WIND_DIR_SHIFT",
    severity: config.severity,
    requires: ["wind_dir"],
    peakField: "wind_direction_shift",
    lookbackMs,
    evaluate: (reading, history) => {
      const direction = reading.wind_dir;
      if (direction === null) return undefined;
      const largestShift: { value: number | null } = { value: null };
      history.forEachPrevious(reading, lookbackMs, (item) => {
        if (item.wind_dir === null) return;
        const shift = shortestAngleDifference(item.wind_dir, direction);
        if (largestShift.value === null || shift > largestShift.value) {
          largestShift.value = shift;
        }
      });
      if (largestShift.value === null) return undefined;
      return largestShift.value > config.directionShiftAbove
        ? makeCandidate(
            "WIND_DIR_SHIFT",
            config.severity,
            reading,
            "wind_direction_shift",
            largestShift.value,
            "max",
            ruleDescriptions.windDirectionShift(config.directionShiftAbove),
            "largest shift",
            "degrees"
          )
        : null;
    }
  };
}

function windChillRule(config: AlertsConfig["WIND_CHILL"]): Rule {
  return {
    code: "WIND_CHILL",
    severity: config.severity,
    requires: ["air_temp", "wind_speed"],
    peakField: "wind_chill",
    lookbackMs: 0,
    evaluate: (reading) => {
      const temperature = reading.air_temp;
      const speed = reading.wind_speed;
      if (temperature === null || speed === null) return undefined;
      if (
        temperature > config.airTemperatureAtMost ||
        speed <= config.windSpeedAbove
      ) {
        return null;
      }
      const speedPower = speed ** 0.16;
      const chill =
        13.12 +
        0.6215 * temperature -
        11.37 * speedPower +
        0.3965 * temperature * speedPower;
      return chill < config.windChillBelow
        ? makeCandidate(
            "WIND_CHILL",
            config.severity,
            reading,
            "wind_chill",
            chill,
            "min",
            ruleDescriptions.windChill(config.windChillBelow),
            "lowest",
            "C"
          )
        : null;
    }
  };
}

function hurricaneConditionsRule(
  config: AlertsConfig["HURRICANE_CONDITIONS"]
): Rule {
  return {
    code: "HURRICANE_CONDITIONS",
    severity: config.severity,
    requires: ["air_pres", "wind_speed"],
    peakField: "wind_speed",
    lookbackMs: 0,
    evaluate: (reading) => {
      const pressure = reading.air_pres;
      const wind = reading.wind_speed;
      if (pressure === null || wind === null) return undefined;
      return pressure < config.pressureBelow && wind > config.windAbove
        ? makeCandidate(
            "HURRICANE_CONDITIONS",
            config.severity,
            reading,
            "wind_speed",
            wind,
            "max",
            ruleDescriptions.hurricane(pressure),
            "highest wind speed",
            "km/h"
          )
        : null;
    }
  };
}

function windRules(config: AlertsConfig): Rule[] {
  const selectWind = (reading: Reading) => reading.wind_speed;
  return [
    above(
      "WIND_HIGH",
      "wind_speed",
      config.WIND_HIGH.windAbove,
      config.WIND_HIGH.severity,
      ruleDescriptions.above("Wind", config.WIND_HIGH.windAbove, "km/h"),
      "peak",
      "km/h",
      selectWind
    ),
    between(
      "WIND_STRONG",
      "wind_speed",
      config.WIND_STRONG.windAtLeast,
      config.WIND_STRONG.windAtMost,
      config.WIND_STRONG.severity,
      ruleDescriptions.between(
        "Wind",
        config.WIND_STRONG.windAtLeast,
        config.WIND_STRONG.windAtMost,
        "km/h"
      ),
      "peak",
      "km/h",
      selectWind
    ),
    below(
      "WIND_CALM",
      "wind_speed",
      config.WIND_CALM.windBelow,
      config.WIND_CALM.severity,
      ruleDescriptions.below("Wind", config.WIND_CALM.windBelow, "km/h"),
      "lowest",
      "km/h",
      selectWind
    )
  ];
}

function temperatureRules(config: AlertsConfig): Rule[] {
  const selectTemperature = (reading: Reading) => reading.air_temp;
  return [
    below(
      "TEMP_EXTREME_COLD",
      "air_temp",
      config.TEMP_EXTREME_COLD.temperatureBelow,
      config.TEMP_EXTREME_COLD.severity,
      ruleDescriptions.below(
        "Temperature",
        config.TEMP_EXTREME_COLD.temperatureBelow,
        "C"
      ),
      "lowest",
      "C",
      selectTemperature
    ),
    above(
      "TEMP_EXTREME_HEAT",
      "air_temp",
      config.TEMP_EXTREME_HEAT.temperatureAbove,
      config.TEMP_EXTREME_HEAT.severity,
      ruleDescriptions.above(
        "Temperature",
        config.TEMP_EXTREME_HEAT.temperatureAbove,
        "C"
      ),
      "highest",
      "C",
      selectTemperature
    ),
    droppedBy(
      "TEMP_RAPID_DROP",
      "air_temp",
      config.TEMP_RAPID_DROP.temperatureDropAbove,
      config.TEMP_RAPID_DROP.severity,
      ruleDescriptions.drop(
        "Temperature",
        config.TEMP_RAPID_DROP.temperatureDropAbove,
        "C"
      ),
      "C",
      config.TEMP_RAPID_DROP.duration,
      selectTemperature
    ),
    windChillRule(config.WIND_CHILL)
  ];
}

function waterRules(config: AlertsConfig): Rule[] {
  const selectWaterTemperature = (reading: Reading) => reading.water_temp;
  return [
    below(
      "WATER_COLD",
      "water_temp",
      config.WATER_COLD.waterTemperatureBelow,
      config.WATER_COLD.severity,
      ruleDescriptions.below(
        "Water temperature",
        config.WATER_COLD.waterTemperatureBelow,
        "C"
      ),
      "lowest",
      "C",
      selectWaterTemperature
    ),
    above(
      "WATER_HOT",
      "water_temp",
      config.WATER_HOT.waterTemperatureAbove,
      config.WATER_HOT.severity,
      ruleDescriptions.above(
        "Water temperature",
        config.WATER_HOT.waterTemperatureAbove,
        "C"
      ),
      "highest",
      "C",
      selectWaterTemperature
    )
  ];
}

function pressureRules(config: AlertsConfig): Rule[] {
  const selectPressure = (reading: Reading) => reading.air_pres;
  return [
    below(
      "PRESSURE_LOW",
      "air_pres",
      config.PRESSURE_LOW.pressureBelow,
      config.PRESSURE_LOW.severity,
      ruleDescriptions.below(
        "Pressure",
        config.PRESSURE_LOW.pressureBelow,
        "hPa"
      ),
      "lowest",
      "hPa",
      selectPressure
    ),
    above(
      "PRESSURE_HIGH",
      "air_pres",
      config.PRESSURE_HIGH.pressureAbove,
      config.PRESSURE_HIGH.severity,
      ruleDescriptions.above(
        "Pressure",
        config.PRESSURE_HIGH.pressureAbove,
        "hPa"
      ),
      "highest",
      "hPa",
      selectPressure
    ),
    droppedBy(
      "PRESSURE_RAPID_DROP",
      "air_pres",
      config.PRESSURE_RAPID_DROP.pressureDropAbove,
      config.PRESSURE_RAPID_DROP.severity,
      ruleDescriptions.drop(
        "Pressure",
        config.PRESSURE_RAPID_DROP.pressureDropAbove,
        "hPa"
      ),
      "hPa",
      config.PRESSURE_RAPID_DROP.duration,
      selectPressure
    )
  ];
}

function combinedRules(config: AlertsConfig): Rule[] {
  return [
    windDirectionShiftRule(config.WIND_DIR_SHIFT),
    hurricaneConditionsRule(config.HURRICANE_CONDITIONS),
    stormWarningRule(config.STORM_WARNING),
    stormApproachingRule(config.STORM_APPROACHING)
  ];
}

export function buildRules(config: AlertsConfig): Rule[] {
  return [
    ...windRules(config),
    ...temperatureRules(config),
    ...waterRules(config),
    ...pressureRules(config),
    ...combinedRules(config)
  ];
}

export function evaluateRule(
  reading: Reading,
  history: ReadingWindow,
  rule: Rule
): Result {
  if (rule.requires.some((field) => reading[field] === null)) return undefined;
  const candidate = rule.evaluate(reading, history);
  if (!candidate) return candidate;
  return {
    ...candidate,
    severity: rule.severity,
    peak: { ...candidate.peak, field: rule.peakField }
  };
}

export function evaluateRules(
  reading: Reading,
  history: ReadingWindow,
  rules: Rule[]
): AlertSignals {
  const signals: AlertSignals = {};
  for (const rule of rules) {
    signals[rule.code] = evaluateRule(reading, history, rule);
  }
  return signals;
}
