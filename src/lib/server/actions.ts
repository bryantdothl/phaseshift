import { NextResponse } from "next/server";

/**
 * Solana Actions (Blinks) plumbing. Spec: https://solana.com/docs/advanced/actions
 * Every Action endpoint, actions.json included, answers OPTIONS and sends these CORS headers.
 */
export const SOLANA_MAINNET = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";

export const ACTION_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids",
  "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
  "X-Action-Version": "2.4",
  "X-Blockchain-Ids": SOLANA_MAINNET,
  "Cache-Control": "no-store",
};

export function actionJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: ACTION_HEADERS });
}

/** ActionError body for 4xx/5xx. */
export function actionError(message: string, status = 400) {
  return actionJson({ message }, status);
}

export function actionOptions() {
  return new Response(null, { status: 204, headers: ACTION_HEADERS });
}

export function publicBase(req: Request): string {
  return (process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || new URL(req.url).origin).replace(/\/$/, "");
}

export const ACTION_TITLE = "PHASESHIFT Trade Guard";

/** Plain wording for each guard verdict and the bot action it maps to. */
export const VERDICT_WORDS: Record<string, { title: string; line: string }> = {
  RED_FLAGS: { title: "RED FLAGS", line: "Evidence points to an issuer-controlled or engineered move. Bots should block." },
  CAUTION: { title: "CAUTION", line: "At least one risky explanation is supported by the data. Bots should hold for review." },
  INCOMPLETE: { title: "INCOMPLETE", line: "The data was not enough to test the risky explanations. Treat it as unknown." },
  NO_RED_FLAGS_FOUND: { title: "NO RED FLAGS FOUND", line: "None of the risky explanations is supported by the data. This is not a price prediction." },
};

/** Solana base58 address of 32 to 44 characters. */
export const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
