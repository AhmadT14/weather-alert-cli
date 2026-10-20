import { z } from "zod";
import { loadAlertsConfig } from "./config/loadAlertsConfig.js";
import { SeveritySchema } from "./types.js";

const severitySchema = SeveritySchema;

export const AlertsConfigSchema = z.object({
  WIND_HIGH: z.object({ windAbove: z.number(), severity: severitySchema }),
  WIND_STRONG: z.object({
    windAtLeast: z.number(),
    windAtMost: z.number(),
    severity: severitySchema
  }),
  WIND_CALM: z.object({ windBelow: z.number(), severity: severitySchema }),
  TEMP_EXTREME_COLD: z.object({
    temperatureBelow: z.number(),
    severity: severitySchema
  }),
  TEMP_EXTREME_HEAT: z.object({
    temperatureAbove: z.number(),
    severity: severitySchema
  }),
  WATER_COLD: z.object({
    waterTemperatureBelow: z.number(),
    severity: severitySchema
  }),
  WATER_HOT: z.object({
    waterTemperatureAbove: z.number(),
    severity: severitySchema
  }),
  PRESSURE_LOW: z.object({
    pressureBelow: z.number(),
    severity: severitySchema
  }),
  PRESSURE_HIGH: z.object({
    pressureAbove: z.number(),
    severity: severitySchema
  }),
  TEMP_RAPID_DROP: z.object({
    temperatureDropAbove: z.number().positive(),
    severity: severitySchema,
    duration: z.number().int().positive()
  }),
  PRESSURE_RAPID_DROP: z.object({
    pressureDropAbove: z.number().positive(),
    severity: severitySchema,
    duration: z.number().int().positive()
  }),
  WIND_DIR_SHIFT: z.object({
    directionShiftAbove: z.number().positive(),
    severity: severitySchema,
    duration: z.number().int().positive()
  }),
  WIND_CHILL: z.object({
    airTemperatureAtMost: z.number(),
    windSpeedAbove: z.number(),
    windChillBelow: z.number(),
    severity: severitySchema
  }),
  HURRICANE_CONDITIONS: z.object({
    pressureBelow: z.number(),
    windAbove: z.number(),
    severity: severitySchema
  }),
  STORM_WARNING: z.object({
    windAbove: z.number().positive(),
    pressureDropAbove: z.number().positive(),
    severity: severitySchema,
    duration: z.number().int().positive()
  }),
  STORM_APPROACHING: z.object({
    windAtMost: z.number(),
    pressureDropAbove: z.number().positive(),
    windIncreaseAbove: z.number().positive(),
    severity: severitySchema,
    duration: z.number().int().positive()
  })
});

export type AlertsConfig = z.infer<typeof AlertsConfigSchema>;

export async function loadAllAlertsConfig(): Promise<AlertsConfig> {
  return loadAlertsConfig(AlertsConfigSchema);
}
