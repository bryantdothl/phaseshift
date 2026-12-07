/** Next.js calls register() once when the server starts. It keeps the free instance awake and starts the autonomous scan loop on the Node.js runtime. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startKeepWarm } = await import("./lib/server/keepwarm");
  startKeepWarm();
  const { startRadar } = await import("./lib/server/radar");
  startRadar();
  const { startWatchlist } = await import("./lib/server/watchlist");
  startWatchlist();
  const { startSelfCheck } = await import("./lib/server/verify");
  startSelfCheck();
  if (process.env.PHASESHIFT_AUTOSCAN === "0") return;
  const { startScheduler } = await import("./lib/server/scan");
  startScheduler();
}
