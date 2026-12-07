/** Next.js calls register() once when the server starts. It starts the autonomous scan loop on the Node.js runtime. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.PHASESHIFT_AUTOSCAN === "0") return;
  const { startScheduler } = await import("./lib/server/scan");
  startScheduler();
}
