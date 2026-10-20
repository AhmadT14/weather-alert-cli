import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

export const envSchema = z.object({
  MONGODB_URI: z.preprocess(
    (value) => value ?? "",
    z
      .string()
      .min(1, "MONGODB_URI is required")
      .pipe(z.string().startsWith("mongodb"))
  )
});

const parseResult = envSchema.safeParse(process.env);
if (!parseResult.success) {
  console.error("Invalid environment variables:");
  console.error(parseResult.error.format());
  process.exit(1);
}

export const env = parseResult.data;
