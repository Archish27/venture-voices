import express from "express";
import cron from "node-cron";
import { collectAllMetrics } from "./collectors/index.js";
import { pushToMixpanel } from "./mixpanel/client.js";
import { logger } from "./utils/logger.js";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Manual trigger endpoint
app.post("/sync", async (req, res) => {
  try {
    logger.info("Manual sync triggered");
    const metrics = await collectAllMetrics();
    await pushToMixpanel(metrics);
    res.json({ success: true, platforms: Object.keys(metrics), timestamp: new Date().toISOString() });
  } catch (err) {
    logger.error("Sync failed", err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Latest metrics cache endpoint
app.get("/metrics", async (req, res) => {
  try {
    const metrics = await collectAllMetrics();
    res.json(metrics);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Daily cron: runs at 6:00 AM IST (00:30 UTC)
cron.schedule("30 0 * * *", async () => {
  logger.info("Daily sync started");
  try {
    const metrics = await collectAllMetrics();
    await pushToMixpanel(metrics);
    logger.info("Daily sync complete");
  } catch (err) {
    logger.error("Daily sync failed", err.message);
  }
});

app.listen(PORT, () => {
  logger.info(`Venture Voices Analytics server running on port ${PORT}`);
  logger.info("Cron: Daily sync scheduled at 6:00 AM IST");
});
