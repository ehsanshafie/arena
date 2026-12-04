// Demo logout is client-side: signed tokens are stateless and expire after seven days.
// Clearing DEMO_AUTH_SECRET invalidates all previously issued demo tokens.
import { ok, withErrors } from "@/lib/api-helpers";

export const POST = withErrors(async () => ok({ loggedOut: true }));
