/**
 * watchlist-cron — nightly (01:30 UTC) kick of watchlist-sync-background,
 * which refreshes the lists and screens every supplier. Background functions
 * can't be scheduled directly. The schedule is also in netlify.toml; change
 * both together.
 */

const { schedule } = require("@netlify/functions");
const { kickBackground } = require("./lib/kick-worker");

const handler = async () => {
  await kickBackground("watchlist-sync-background", { mode: "full" }, "watchlist-cron");
  return { statusCode: 200 };
};

exports.handler = schedule("30 1 * * *", handler);
