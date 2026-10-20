import { z } from "zod";

export const SeveritySchema = z.enum(["warning", "advisory", "info"]);

export const alertCodes = [
  "WIND_HIGH",
  "WIND_STRONG",
  "WIND_CALM",
  "TEMP_EXTREME_COLD",
  "TEMP_EXTREME_HEAT",
  "WATER_COLD",
  "WATER_HOT",
  "PRESSURE_LOW",
  "PRESSURE_HIGH",
  "TEMP_RAPID_DROP",
  "PRESSURE_RAPID_DROP",
  "WIND_DIR_SHIFT",
  "WIND_CHILL",
  "HURRICANE_CONDITIONS",
  "STORM_WARNING",
  "STORM_APPROACHING"
] as const;

export const AlertCodeSchema = z.enum(alertCodes);

export type AlertCode = z.infer<typeof AlertCodeSchema>;
export type Severity = z.infer<typeof SeveritySchema>;

export const ReadingSchema = z.object({
  record_time: z.date(),
  air_pres: z.number().nullable(),
  air_temp: z.number().nullable(),
  water_temp: z.number().nullable(),
  wind_dir: z.number().nullable(),
  wind_speed: z.number().nullable()
});

export type Reading = z.infer<typeof ReadingSchema>;

export const AlertSchema = z.object({
  code: AlertCodeSchema,
  severity: SeveritySchema,
  startTime: z.date(),
  endTime: z.date(),
  readingsCount: z.number().int().positive(),
  peak: z.object({
    field: z.string(),
    value: z.number(),
    time: z.date()
  }),
  message: z.string()
});

export type Alert = z.infer<typeof AlertSchema>;
export const AlertEventSchema = AlertSchema;
export type AlertEvent = Alert;
