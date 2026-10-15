import { Command } from "commander";
import { runImport } from "./parsingData.js";
import { detectCommand } from "./detectCommand.js";

const program = new Command();

program.name("weather-alert").description("");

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
    detectCommand(from, to);
  });

program.parseAsync().catch(console.error);
