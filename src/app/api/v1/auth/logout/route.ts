// Demo logout clears the browser cookie; any copied stateless token expires after seven days.
// Clearing DEMO_AUTH_SECRET invalidates all previously issued demo tokens.
import { ok, withErrors } from "@/lib/api-helpers";
import { clearDemoAuthCookie } from "@/lib/server-auth";

export const POST = withErrors(async () => clearDemoAuthCookie(ok({ loggedOut: true })));
