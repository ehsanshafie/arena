import { documentScope } from "@/lib/document-scope";
import { requireAuth, visitorsViewGate } from "@/lib/server-auth";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, created, withErrors, listQuery, apiMeta, parseBody } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { visitorsManageGate } from "@/lib/server-auth";

export const GET = withErrors(async (req: NextRequest) => {
  const gate = visitorsViewGate(req); if (gate) return gate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  const scope = documentScope(ds, auth.session);
  const visitors = ds.users.filter(u => scope.visitor(u));
  const sp = req.nextUrl.searchParams;
  const l = listQuery(visitors as unknown as Record<string, unknown>[], sp, {
    filter: (v, sp) => {
      const st = sp.get("status"); if (st && v.status !== st) return false;
      const sup = sp.get("supervisor_id"); if (sup && v.supervisorId !== sup) return false;
      const t = sp.get("territory_id"); if (t && !(v.territoryIds as string[]).includes(t)) return false;
      return true;
    },
    searchFields: ["name", "phone", "title"],
    sortDefault: "name", perPageDefault: 20,
  });
  return ok(l.items, apiMeta(l));
});

const createSchema = z.object({
  name: z.string().min(2),
  phone: z.string().regex(/^09\d{9}$/, "فرمت شماره موبایل نامعتبر است"),
  supervisorId: z.string().nullable().optional(),
  territoryIds: z.array(z.string()).default([]),
  dailyTarget: z.number().int().min(0).max(50).default(8),
  title: z.string().default("ویزیتور فروش"),
});
export const POST = withErrors(async (req: NextRequest) => {
  const gate = visitorsManageGate(req); if (gate) return gate;
  const parsed = await parseBody(req, createSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const id = `user-vis-${Date.now().toString(36)}`;
  const visitor = demoStore.mutate(ds => {
    const parts = d.name.split(" ");
    const v = {
      id, role: "visitor" as const, name: d.name, phone: d.phone, email: `${id}@cheraghestan.ir`,
      title: d.title, supervisorId: d.supervisorId ?? null, territoryIds: d.territoryIds,
      status: "not_started" as const, dailyTarget: d.dailyTarget, hireDate: new Date().toISOString(),
      avatarColor: "#276e54", initials: ((parts[0]?.[0] ?? "و") + (parts[1]?.[0] ?? "")).trim(),
    };
    ds.users.push(v);
    return v;
  });
  return created(visitor);
});
