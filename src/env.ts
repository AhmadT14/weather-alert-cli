import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

export const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  MONGO_URI: z
    .string()
    .url({ message: "MONGO_URI must be a valid MongoDB connection string" })
    .min(1, "MONGO_URI is required")
});

const parseResult = envSchema.safeParse(process.env);
if (!parseResult.success) {
  console.error("Invalid environment variables:");
  console.error(parseResult.error.format());
  process.exit(1);
}

export const env = parseResult.data;
