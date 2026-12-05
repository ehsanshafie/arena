// ─── «این فروشگاه قبلاً ثبت شده؟» — the one endpoint both the map and the profile ask ───
// GET /api/v1/customers/match?q=…&phones=…&address=…&lat=…&lng=…&exclude=…
//
// Returns existing customers ranked by how strongly they look like the same shop, with a
// human-readable reason per row. Nothing is written here: the UI shows the candidates and
// the operator either attaches the new location/phones to one of them or creates a new
// customer. This keeps the demo honest — no silent merges, no duplicate shops.
import { NextRequest } from "next/server";
import { ok, withErrors, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requireAuth, customersViewGate, sessionCanView } from "@/lib/server-auth";
import { documentScope } from "@/lib/document-scope";
import { matchCustomers, parsePhones } from "@/lib/customer-match";
import type { Customer } from "@/lib/types";

export const GET = withErrors(async (req: NextRequest) => {
  const gate = customersViewGate(req); if (gate) return gate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  if (!sessionCanView(auth.session, "customer_contacts")) return fail(403, "FORBIDDEN", "دسترسی به اطلاعات تماس مشتریان ندارید");

  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  // accepts «۰۹۱۳ ۱۲۳ ۴۵۶۷»، «0913-1234567، 03135550000» or +98 forms
  const phones = parsePhones(sp.get("phones") ?? "").phones;
  const lat = Number(sp.get("lat"));
  const lng = Number(sp.get("lng"));
  const hasPin = Number.isFinite(lat) && Number.isFinite(lng) && sp.has("lat") && sp.has("lng");
  const address = (sp.get("address") ?? "").trim();
  const exclude = sp.get("exclude") ?? undefined;
  const limit = Math.min(10, Math.max(1, Number(sp.get("limit") ?? 6) || 6));

  if (!q && !phones.length && !hasPin && address.length < 4) {
    return ok({ items: [], query: { q, phones, address }, strong: false });
  }

  const ds = demoStore.data;
  const scope = documentScope(ds, auth.session);
  const pool = ds.customers.filter(scope.customer);

  const matches = matchCustomers<Customer>(
    { name: q, phones, address, lat: hasPin ? lat : null, lng: hasPin ? lng : null, excludeId: exclude },
    pool,
    limit,
  );

  return ok({
    query: { q, phones, address, lat: hasPin ? lat : null, lng: hasPin ? lng : null },
    // the richer row the pickers need: who owns it, where, how much they buy, and whether
    // the map still has no pin for them (exactly the «old customer, not on the map» case)
    items: matches.map(match => {
      const customer = match.customer;
      return {
        id: customer.id,
        name: customer.name,
        category: customer.category,
        contactPerson: customer.contactPerson,
        phones: customer.phones,
        address: customer.address,
        lat: customer.lat,
        lng: customer.lng,
        hasLocation: customer.lat != null && customer.lng != null,
        territoryId: customer.territoryId,
        assignedVisitorId: customer.assignedVisitorId,
        assignedVisitorName: ds.users.find(user => user.id === customer.assignedVisitorId)?.name ?? null,
        status: customer.status,
        totalPurchases: customer.totalPurchases,
        outstandingBalance: customer.outstandingBalance,
        lastVisitAt: customer.lastVisitAt,
        score: match.score,
        reasons: match.reasons,
        why: match.why,
      };
    }),
    strong: matches.length > 0 && (matches[0].score >= 0.62 || matches[0].reasons.includes("phone")),
  });
});
