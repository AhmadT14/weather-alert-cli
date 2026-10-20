import { readFile } from "node:fs/promises";
import { z } from "zod";

let configText: string | undefined;
const configCache = new Map<z.ZodType, unknown>();

export async function loadAlertsConfig<T>(schema: z.ZodType<T>): Promise<T> {
  const cachedConfig = configCache.get(schema);
  if (cachedConfig) return cachedConfig as T;

  configText ??= await readFile(
    new URL("../../config/alerts.json", import.meta.url),
    "utf8"
  );
  const config = schema.parse(JSON.parse(configText));
  configCache.set(schema, config);
  return config;
}
