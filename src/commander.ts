import { Command } from "commander";
import { runImport } from "./parsingData.js";
import { detectCommand } from "./detectCommand.js";
import { alertsCommand } from "./alertsCommand.js";

const program = new Command();

program.name("weather").description("");

program
  .command("import")
  .description("import data from csv file")
  .argument("<file>", "file to parse")
  .action(async (file) => {
    await runImport(file);
  });

program
  .command("detect")
  .description("Detect changes or events within a date range")
  .option("--from <date>", "start date (YYYY-MM-DD)")
  .option("--to <date>", "end date (YYYY-MM-DD)")
  .action(async (options) => {
    const { from, to } = options;
    if (!from || !to) {
      throw new Error("Both --from and --to dates are required.");
    }
    await detectCommand(from, to);
  });

program
  .command("alerts")
  .description("Fetch weather alerts")
  .option("--code <code>", "Filter by alert code (e.g., WIND_HIGH)")
  .option("--severity <severity>", "Filter by severity (e.g., warning, error)")
  .option("--from <date>", "Filter starting from date (YYYY-MM-DD)")
  .option("--to <date>", "Filter through date (YYYY-MM-DD)")
  .action(async (options) => {
    const alerts = await alertsCommand(
      options.code,
      options.severity,
      options.from,
      options.to
    );
    console.log(JSON.stringify(alerts, null, 2));
  });

program.parseAsync().catch(console.error);
