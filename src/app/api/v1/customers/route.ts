import { documentScope } from "@/lib/document-scope";
import { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth, customersViewGate, featureEditGate } from "@/lib/server-auth";
import { ok, created, withErrors, listQuery, apiMeta, parseBody, notFound } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { normalizePhone } from "@/lib/customer-match";

/** Comparable digits of a phone-ish query: Persian digits, spaces, dashes and +98 all collapse. */
const phoneDigits = (value: string) => normalizePhone(value).replace(/\D/g, "");

export const GET = withErrors(async (req: NextRequest) => {
  const gate = customersViewGate(req); if (gate) return gate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const ds = demoStore.data;
  const scope = documentScope(ds, auth.session);
  const visible = ds.customers.filter(v => scope.customer(v));
  const l = listQuery(visible as unknown as Record<string, unknown>[], req.nextUrl.searchParams, {
    filter: (c, sp) => {
      const t = sp.get("territory_id"); if (t && c.territoryId !== t) return false;
      const v = sp.get("visitor_id"); if (v && c.assignedVisitorId !== v) return false;
      const cat = sp.get("category"); if (cat && c.category !== cat) return false;
      const st = sp.get("status"); if (st && c.status !== st) return false;
      const geo = sp.get("has_location"); if (geo === "1" && c.lat == null) return false; if (geo === "0" && c.lat != null) return false;
      return true;
    },
    searchFields: ["name", "contactPerson", "address", "category"],
    // Phones are searched server-side too, tolerant of Persian digits, spaces, dashes and
    // +98/0098 prefixes — «۰۹۱۳ ۱۲۳ ۴۵۶۷» must find the customer whose phone is 09131234567.
    searchExtra: (c, q) => {
      const needle = phoneDigits(q);
      if (needle.length < 4) return false;
      return ((c as unknown as { phones: string[] }).phones ?? []).some(phone => phoneDigits(phone).includes(needle));
    },
    sortDefault: "createdAt", perPageDefault: 20,
  });
  return ok(l.items, apiMeta(l));
});

const createSchema = z.object({
  name: z.string().min(2),
  category: z.string().min(2),
  contactPerson: z.string().min(2),
  // accepts Persian digits, spaces/dashes and +98/0098 — normalised before validation
  phones: z.array(z.string())
    .min(1, "حداقل یک شمارهٔ تماس لازم است")
    .transform(list => list.map(normalizePhone))
    .refine(list => list.every(phone => /^0\d{9,10}$/.test(phone)), "شماره تماس نامعتبر است"),
  address: z.string().min(5),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  territoryId: z.string().nullable().optional(),
  assignedVisitorId: z.string().nullable().optional(),
  tags: z.array(z.string()).default([]),
  status: z.enum(["active","inactive","prospect"]).default("active"),
  priceTier: z.enum(["retail", "wholesale", "key_account"]).optional().default("retail"),
  bypassDuplicateCheck: z.boolean().optional(),
});
export const POST = withErrors(async (req: NextRequest) => {
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const editGate = featureEditGate("customer_create")(req); if (editGate) return editGate;
  const parsed = await parseBody(req, createSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  // Duplicate phone detection
  const ds = demoStore.data;
  const scope = documentScope(ds, auth.session);
  if (d.assignedVisitorId && !scope.visitor(ds.users.find(u => u.id === d.assignedVisitorId))) return notFound("ویزیتور");
  const normalizedPhones = new Set(d.phones.map(normalizePhone));
  const dup = ds.customers.find(c => c.phones.some(p => normalizedPhones.has(normalizePhone(p))));
  if (dup && !d.bypassDuplicateCheck) {
    return new Response(JSON.stringify({ success: false, error: { code: "DUPLICATE_PHONE", message: scope.customer(dup) ? `مشتری مشابهی با این شماره ثبت شده است: ${dup.name}` : "مشتری مشابهی با این شماره ثبت شده است", ...(scope.customer(dup) ? { details: { existingId: dup.id } } : {}) } }), { status: 409, headers: { "content-type": "application/json" } });
  }
  const id = `cust-${String(Date.now()).slice(-6)}`;
  const customer = demoStore.mutate(ds2 => {
    const c = {
      id, name: d.name, category: d.category, contactPerson: d.contactPerson, phones: d.phones,
      address: d.address, lat: d.lat ?? null, lng: d.lng ?? null,
      territoryId: d.territoryId ?? null, assignedVisitorId: d.assignedVisitorId ?? null,
      tags: d.tags, status: d.status, outstandingBalance: 0,
      creditLimit: 500_000_000, // سقف پیش‌فرض برای مشتری جدید — قابل تنظیم توسط مالی
      priceTier: d.priceTier,
      customValues: {},
      createdAt: new Date().toISOString(), createdBy: auth.session.userId,
      notes: [], totalPurchases: 0, lastVisitAt: null, nextVisitAt: null,
    };
    ds2.customers.push(c);
    ds2.activities.unshift({ id: `act-${Date.now().toString(36)}`, type: "customer.created", message: `مشتری جدید «${c.name}» ثبت شد`, customerId: c.id, createdAt: c.createdAt, demo: true });
    return c;
  });
  return created(customer);
});
