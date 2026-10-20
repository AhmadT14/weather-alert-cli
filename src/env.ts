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
  throw new Error(
    `Invalid environment variables: ${JSON.stringify(z.treeifyError(parseResult.error))}`
  );
}

export const env = parseResult.data;
