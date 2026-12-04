// Demo logout is client-side; the UI clears its persisted selected account.
import { ok, withErrors } from "@/lib/api-helpers";

export const POST = withErrors(async () => ok({ loggedOut: true }));
