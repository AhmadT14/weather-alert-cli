import { Command, Option } from "commander";
import { z } from "zod";
import { alertCodes } from "./types.js";
import { runImport } from "./commands/importCommand.js";
import { detectCommand } from "./commands/detectCommand.js";
import { alertsCommand } from "./commands/alertsCommand.js";

const program = new Command();
const dateSchema = z.iso.date();

program.name("weather").description("");

program
  .command("import")
  .description("import data from csv file")
  .argument("<file>", "file to parse")
  .action(async (file: unknown) => {
    if (typeof file !== "string") throw new Error("Expected a CSV file path.");
    await runImport(file);
  });

program
  .command("detect")
  .description("Detect changes or events within a date range")
  .requiredOption("--from <date>", "start date (YYYY-MM-DD)")
  .requiredOption("--to <date>", "end date (YYYY-MM-DD)")
  .action(async (options: unknown) => {
    const from = getStringOption(options, "from");
    const to = getStringOption(options, "to");
    if (from === undefined || to === undefined) {
      throw new Error("Both --from and --to dates are required.");
    }
    if (!dateSchema.safeParse(from).success) {
      throw new Error("Invalid --from date; expected a valid YYYY-MM-DD date.");
    }
    if (!dateSchema.safeParse(to).success) {
      throw new Error("Invalid --to date; expected a valid YYYY-MM-DD date.");
    }
    await detectCommand(from, to);
  });

program
  .command("alerts")
  .description("Fetch weather alerts")
  .addOption(
    new Option("--code <code>", "Filter by alert code").choices([...alertCodes])
  )
  .addOption(
    new Option("--severity <severity>", "Filter by severity").choices([
      "warning",
      "advisory",
      "info"
    ])
  )
  .option("--from <date>", "Filter starting from date (YYYY-MM-DD)")
  .option("--to <date>", "Filter through date (YYYY-MM-DD)")
  .action(async (options: unknown) => {
    const code = getStringOption(options, "code");
    const severity = getStringOption(options, "severity");
    const from = getStringOption(options, "from");
    const to = getStringOption(options, "to");
    if (from && !dateSchema.safeParse(from).success) {
      throw new Error("Invalid --from date; expected a valid YYYY-MM-DD date.");
    }
    if (to && !dateSchema.safeParse(to).success) {
      throw new Error("Invalid --to date; expected a valid YYYY-MM-DD date.");
    }

    const alerts = await alertsCommand(code, severity, from, to);
    console.log(JSON.stringify(alerts, null, 2));
  });

program.parseAsync().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});

function getStringOption(options: unknown, name: string): string | undefined {
  if (typeof options !== "object" || options === null || !(name in options)) {
    return undefined;
  }
  const value = (options as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
}
