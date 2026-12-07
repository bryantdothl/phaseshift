import { getCase } from "@/lib/server/store";
import { actionError, actionJson, actionOptions, publicBase } from "@/lib/server/actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = actionOptions;

/** external-link step of the Trade Guard Blink: opens the full case with every number linked to its source call. */
export async function POST(req: Request) {
  const id = new URL(req.url).searchParams.get("case") ?? "";
  if (!(await getCase(id))) return actionError("case not found", 404);
  return actionJson({ type: "external-link", externalLink: `${publicBase(req)}/case/${id}` });
}
