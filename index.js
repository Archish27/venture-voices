import "dotenv/config";
import { collectInstagram } from "./instagram.js";
import { collectYouTube } from "./youtube.js";
import { collectLinkedIn } from "./linkedin.js";
import { collectSpotify } from "./spotify.js";
import { logger } from "../utils/logger.js";

/**
 * Runs all collectors in parallel. Failed collectors log errors but
 * don't block the others — partial data is still pushed to Mixpanel.
 */
export async function collectAllMetrics() {
  const [instagram, youtube, linkedin, spotify] = await Promise.allSettled([
    collectInstagram(),
    collectYouTube(),
    collectLinkedIn(),
    collectSpotify(),
  ]);

  const metrics = {};

  if (instagram.status === "fulfilled") {
    metrics.instagram = instagram.value;
    logger.info("✓ Instagram collected");
  } else {
    logger.error("✗ Instagram failed:", instagram.reason?.message);
  }

  if (youtube.status === "fulfilled") {
    metrics.youtube = youtube.value;
    logger.info("✓ YouTube collected");
  } else {
    logger.error("✗ YouTube failed:", youtube.reason?.message);
  }

  if (linkedin.status === "fulfilled") {
    metrics.linkedin = linkedin.value;
    logger.info("✓ LinkedIn collected");
  } else {
    logger.error("✗ LinkedIn failed:", linkedin.reason?.message);
  }

  if (spotify.status === "fulfilled") {
    metrics.spotify = spotify.value;
    logger.info("✓ Spotify collected");
  } else {
    logger.error("✗ Spotify failed:", spotify.reason?.message);
  }

  metrics.collectedAt = new Date().toISOString();
  metrics.platforms = Object.keys(metrics).filter((k) => k !== "collectedAt" && k !== "platforms");

  return metrics;
}
