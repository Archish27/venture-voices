#!/usr/bin/env node
/**
 * Run as: npm run sync
 * Triggers a one-off collection + Mixpanel push without starting the server.
 */
import "dotenv/config";
import { collectAllMetrics } from "../collectors/index.js";
import { pushToMixpanel } from "../mixpanel/client.js";
import { logger } from "../utils/logger.js";

(async () => {
  logger.info("Manual sync starting...");
  try {
    const metrics = await collectAllMetrics();
    logger.info(`Collected from: ${metrics.platforms?.join(", ")}`);
    const count = await pushToMixpanel(metrics);
    logger.info(`Done. ${count} events pushed to Mixpanel.`);
    console.log("\nMetrics snapshot:");
    console.log(JSON.stringify(metrics, null, 2));
  } catch (err) {
    logger.error("Sync failed:", err.message);
    process.exit(1);
  }
})();
