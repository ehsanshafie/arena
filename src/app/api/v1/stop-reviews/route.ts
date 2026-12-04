import { documentScope } from "@/lib/document-scope";
import { requireAuth } from "@/lib/server-auth";
import { notFound } from "@/lib/api-helpers";
import { NextRequest } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { ok, created, withErrors, parseBody } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requirePermission, getSession } from "@/lib/server-auth";
import type { StopReview } from "@/lib/types";

// Stop classification workflow (P5): a manager reviews machine-detected stops.
// Every review is appended (full history); the latest per (visitorId, stopStartTs) is the current verdict.
export const GET = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const visitorId = req.nextUrl.searchParams.get("visitorId");
  const ds = demoStore.data;
  const items = ds.stopReviews
    .filter(r => documentScope(ds, auth.session).allowedOwner(r.visitorId) && (!visitorId || r.visitorId === visitorId))
    .sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt));
  return ok(items);
});

const schema = z.object({
  visitorId: z.string().min(1),
  stopStartTs: z.string().min(1),
  action: z.enum(["confirmed_visit", "confirmed_stop", "rejected"]),
  note: z.string().max(500).default(""),
});

export const POST = withErrors(async (req: NextRequest) => {
  const auth = requirePermission(req, "visits.manage");
  if ("response" in auth) return auth.response;
  const session = getSession(req);
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  if (!documentScope(demoStore.data, auth.session).visitor(demoStore.data.users.find(u => u.id === d.visitorId))) return notFound("ویزیتور");
  const review: StopReview = {
    id: `stop-${crypto.randomUUID()}`, visitorId: d.visitorId, stopStartTs: d.stopStartTs,
    action: d.action, note: d.note, reviewedBy: session?.name ?? "نامشخص",
    reviewedAt: new Date().toISOString(), demo: true,
  };
  demoStore.mutate(ds => { ds.stopReviews.unshift(review); });
  return created(review);
});
