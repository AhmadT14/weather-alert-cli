import { loadAllAlertsConfig } from "../src/config.js";
import { buildRules, evaluateRules } from "../src/detection/ruleFactories.js";
import type { AlertCandidate } from "../src/detection/eventTracker.js";
import { ReadingWindow } from "../src/detection/readingWindow.js";
import type { AlertCode, Reading } from "../src/types.js";

export async function evaluateRule(
  code: AlertCode,
  rows: Reading[]
): Promise<AlertCandidate | null | undefined> {
  const current = rows.at(-1);
  if (!current) return undefined;
  const config = await loadAllAlertsConfig();
  const rules = buildRules(config);
  const history = new ReadingWindow(
    Math.max(...rules.map((rule) => rule.lookbackMs))
  );
  for (const row of rows.slice(0, -1)) history.push(row);
  return evaluateRules(current, history, rules)[code];
}
