import { NextRequest } from "next/server";
import { ok, withErrors, listQuery, apiMeta } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";

export const GET = withErrors(async (req: NextRequest) => {
  const ds = demoStore.data;
  const l = listQuery(ds.activities as unknown as Record<string, unknown>[], req.nextUrl.searchParams, { sortDefault: "createdAt", perPageDefault: 30 });
  return ok(l.items, apiMeta(l));
});
