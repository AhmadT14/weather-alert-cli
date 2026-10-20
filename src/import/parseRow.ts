import { ReadingSchema, type Reading } from "../types.js";

const numericFieldRules = {
  air_pres: { min: 850, max: 1090 },
  air_temp: { min: -90, max: 60 },
  water_temp: { min: -5, max: 40 },
  wind_dir: { min: 0, max: 360 },
  wind_speed: { min: 0, max: 400, multiplier: 3.6 }
} as const;

type NumericField = keyof typeof numericFieldRules;
type NumericIssue = "empty" | "non-numeric" | "out-of-range";
const fields: NumericField[] = [
  "air_pres",
  "air_temp",
  "water_temp",
  "wind_dir",
  "wind_speed"
];

function parseRecordTime(rawTime: string): Date {
  const withoutTimezone = rawTime.match(
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/
  );
  const datePart = withoutTimezone?.[1];
  const timePart = withoutTimezone?.[2];
  return datePart !== undefined && timePart !== undefined
    ? new Date(`${datePart}T${timePart}Z`)
    : new Date(rawTime);
}

function parseNumericField(
  rawValue: unknown,
  field: NumericField
): { value: number | null; issue: NumericIssue | null } {
  if (rawValue === null || rawValue === undefined) {
    return { value: null, issue: "empty" };
  }
  if (typeof rawValue !== "string" && typeof rawValue !== "number") {
    return { value: null, issue: "non-numeric" };
  }
  const normalized =
    typeof rawValue === "string" ? rawValue.trim() : String(rawValue);
  if (normalized === "") return { value: null, issue: "empty" };
  const number = Number(normalized);
  if (!Number.isFinite(number)) return { value: null, issue: "non-numeric" };

  const rule = numericFieldRules[field];
  const value =
    "multiplier" in rule
      ? Math.round(number * rule.multiplier * 100) / 100
      : number;
  if (value < rule.min || value > rule.max) {
    return { value: null, issue: "out-of-range" };
  }
  return { value, issue: null };
}

export type ParsedRow = {
  reading: Reading | null;
  timestamp: string | null;
  issues: Partial<Record<NumericField, NumericIssue>>;
};

export function parseRow(raw: unknown): ParsedRow {
  if (typeof raw !== "object" || raw === null) {
    return { reading: null, timestamp: null, issues: {} };
  }
  const row = raw as Record<string, unknown>;
  const rawTime = row["record_time"];
  if (typeof rawTime !== "string" || rawTime.trim() === "") {
    return { reading: null, timestamp: null, issues: {} };
  }

  const parsedTime = ReadingSchema.shape.record_time.safeParse(
    parseRecordTime(rawTime)
  );
  if (!parsedTime.success)
    return { reading: null, timestamp: null, issues: {} };

  const values = Object.fromEntries(
    fields.map((field) => [field, parseNumericField(row[field], field)])
  ) as Record<NumericField, ReturnType<typeof parseNumericField>>;
  const issues: Partial<Record<NumericField, NumericIssue>> = {};
  for (const field of fields) {
    const issue = values[field].issue;
    if (issue) issues[field] = issue;
  }

  const validated = ReadingSchema.safeParse({
    record_time: parsedTime.data,
    ...Object.fromEntries(fields.map((field) => [field, values[field].value]))
  });
  return validated.success
    ? { reading: validated.data, timestamp: rawTime, issues }
    : { reading: null, timestamp: null, issues };
}
