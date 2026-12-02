// Demo logout — revokes the caller's demo token server-side.
import { NextRequest } from "next/server";
import { ok, withErrors } from "@/lib/api-helpers";
import { revokeDemoToken } from "@/lib/server-auth";

export const POST = withErrors(async (req: NextRequest) => {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(demo-token-[a-f0-9]{32})$/.exec(h.trim());
  if (m) revokeDemoToken(m[1]);
  return ok({ revoked: !!m });
});
