import { actionJson, actionOptions } from "@/lib/server/actions";

export const dynamic = "force-static";
export const OPTIONS = actionOptions;

/** Lets Blink clients map this site's URLs to its Solana Action endpoints. */
export function GET() {
  return actionJson({
    rules: [
      { pathPattern: "/blink", apiPath: "/api/actions/guard" },
      { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
    ],
  });
}
