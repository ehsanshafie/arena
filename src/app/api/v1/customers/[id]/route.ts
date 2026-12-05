import { documentScope } from "@/lib/document-scope";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, withErrors, parseBody, notFound, fail } from "@/lib/api-helpers";
import { requireAuth, requirePermission, customersViewGate, sessionCanView } from "@/lib/server-auth";
import { canPlanCustomer } from "@/lib/visit-planning";
import { demoStore } from "@/infrastructure/mock/store";
import { mergeCustomValues, validateCustomValues } from "@/lib/field-defs";
import { normalizePhone } from "@/lib/customer-match";

export const GET = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const gate = customersViewGate(req); if (gate) return gate;
  const auth = requireAuth(req); if ("response" in auth) return auth.response;
  const { id } = await ctx.params;
  const ds = demoStore.data;
  const c = ds.customers.find(c => c.id === id);
  if (!c) return notFound("مشتری");
  const scope = documentScope(ds, auth.session);
  if (!scope.customer(c)) return notFound("مشتری");
  const ownRecord = (visitorId: string) => scope.allowedOwner(visitorId);
  const visits = ds.visits.filter(v => v.customerId === id && ownRecord(v.visitorId)).sort((a, b) => b.plannedAt.localeCompare(a.plannedAt));
  const orders = ds.orders.filter(o => o.customerId === id && ownRecord(o.visitorId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const tasks = ds.tasks.filter(t => t.customerId === id && ownRecord(t.visitorId));
  // Financial data is its own configurable feature: hide (not blank) when not granted.
  const ledgerAllowed = sessionCanView(auth.session, "customer_ledger");
  const contactsAllowed = sessionCanView(auth.session, "customer_contacts");
  return ok({
    ...c,
    ...(ledgerAllowed ? {} : { outstandingBalance: null, creditLimit: null, totalPurchases: null }),
    ...(contactsAllowed ? {} : { phones: [], address: "" }),
    ledgerVisible: ledgerAllowed,
    contactsVisible: contactsAllowed,
    assignedVisitor: ds.users.find(u => u.id === c.assignedVisitorId) ?? null,
    territory: ds.territories.find(t => t.id === c.territoryId) ?? null,
    visits, orders, tasks,
  });
});

const patchSchema = z.object({
  name: z.string().min(2).optional(),
  category: z.string().optional(),
  contactPerson: z.string().optional(),
  phones: z.array(z.string()).optional(),
  address: z.string().optional(),
  lat: z.number().nullable().optional(),
  lng: z.number().nullable().optional(),
  territoryId: z.string().nullable().optional(),
  assignedVisitorId: z.string().nullable().optional(),
  status: z.enum(["active","inactive","prospect"]).optional(),
  tags: z.array(z.string()).optional(),
  addNote: z.string().optional(),
  /** set when the operator knowingly attaches a phone number another customer already has */
  bypassDuplicateCheck: z.boolean().optional(),
  // admin-defined custom field values, keyed by definition key
  customValues: z.record(z.string(), z.union([
    z.string(), z.number(), z.boolean(), z.null(),
    z.array(z.string()),
    z.array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))),
  ])).optional(),
});
export const PATCH = withErrors(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const parsed = await parseBody(req, patchSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  // Visitors may only touch their field values + notes; everything else requires customers.manage
  const touchesOnlyFieldValues = Object.keys(d).every(k => k === "customValues" || k === "addNote");
  let actorName = "نامشخص";
  const sessionAuth = requireAuth(req); if ("response" in sessionAuth) return sessionAuth.response;
  const scope = documentScope(demoStore.data, sessionAuth.session);
  if (!scope.customer(demoStore.data.customers.find(c => c.id === id))) return notFound("مشتری");
  if (d.assignedVisitorId && !scope.visitor(demoStore.data.users.find(u => u.id === d.assignedVisitorId))) return notFound("ویزیتور");
  if (touchesOnlyFieldValues) {
    const auth = requireAuth(req);
    if ("response" in auth) return auth.response;
    actorName = auth.session.name;
    if (auth.session.role === "visitor") {
      const ds = demoStore.data;
      const visitor = ds.users.find(u => u.id === auth.session.userId && u.role === "visitor");
      const customer = ds.customers.find(c => c.id === id);
      if (!customer || !visitor || !canPlanCustomer(visitor, customer)) return notFound("مشتری");
    }
  } else {
    const auth = requirePermission(req, "customers.manage");
    if ("response" in auth) return auth.response;
    actorName = auth.session.name;
  }

  // ── phone list: normalise, de-duplicate, validate, and guard against duplicates ──
  if (d.phones) {
    const phones = [...new Set(d.phones.map(normalizePhone).filter(Boolean))];
    const invalid = phones.filter(phone => !/^0\d{9,10}$/.test(phone));
    if (invalid.length) return fail(422, "INVALID_PHONE", `شمارهٔ تماس نامعتبر: ${invalid.join("، ")}`);
    if (!phones.length) return fail(422, "INVALID_PHONE", "حداقل یک شمارهٔ تماس لازم است");
    if (!d.bypassDuplicateCheck) {
      const ds = demoStore.data;
      const clash = ds.customers.find(other => other.id !== id && other.phones.some(phone => phones.includes(normalizePhone(phone))));
      if (clash) return fail(409, "DUPLICATE_PHONE", `این شماره در پروندهٔ «${clash.name}» ثبت شده است`, { existingId: clash.id, existingName: clash.name });
    }
    d.phones = phones;
  }
  const { bypassDuplicateCheck: _bypass, ...patch } = d;
  // lat/lng must always travel together — a lone coordinate would place the shop badly
  if (("lat" in patch) !== ("lng" in patch)) return fail(422, "INCOMPLETE_LOCATION", "طول و عرض جغرافیایی باید با هم ارسال شوند");

  // Pre-validate custom values (needs read access before mutate)
  let mergedCustom: Record<string, import("@/lib/types").CustomFieldValue> | undefined;
  if (d.customValues) {
    const ds = demoStore.data;
    const existing = ds.customers.find(c => c.id === id);
    if (!existing) return notFound("مشتری");
    const defs = ds.customerFieldDefinitions;
    const unknown = Object.keys(d.customValues).filter(k => !defs.some(f => f.key === k && f.active));
    if (unknown.length) return fail(422, "UNKNOWN_FIELDS", `فیلد(های) ناشناخته یا غیرفعال: ${unknown.join("، ")}`);
    const merged = mergeCustomValues(defs, existing.customValues ?? {}, d.customValues);
    const errors = validateCustomValues(defs.filter(f => Object.keys(d.customValues!).includes(f.key)), merged);
    if (errors.length) return fail(422, "FIELD_VALIDATION", errors[0].message, errors);
    mergedCustom = merged;
  }

  const updated = demoStore.mutate(ds => {
    const c = ds.customers.find(c => c.id === id);
    if (!c) return null;
    const { addNote, customValues: _cv, ...rest } = patch;
    const hadLocation = c.lat != null && c.lng != null;
    const addedPhones = rest.phones ? rest.phones.filter(phone => !c.phones.includes(phone)) : [];
    Object.assign(c, rest);
    const hasLocation = c.lat != null && c.lng != null;
    if (!hadLocation && hasLocation) {
      ds.activities.unshift({ id: `act-${Date.now().toString(36)}`, type: "customer.location", message: `موقعیت مکانی برای «${c.name}» ثبت شد`, customerId: c.id, createdAt: new Date().toISOString(), demo: true });
    } else if (hadLocation && hasLocation && (rest.lat !== undefined || rest.lng !== undefined)) {
      ds.activities.unshift({ id: `act-${Date.now().toString(36)}`, type: "customer.location", message: `موقعیت مکانی «${c.name}» اصلاح شد`, customerId: c.id, createdAt: new Date().toISOString(), demo: true });
    } else if (hadLocation && !hasLocation) {
      ds.activities.unshift({ id: `act-${Date.now().toString(36)}`, type: "customer.location", message: `موقعیت مکانی «${c.name}» حذف شد`, customerId: c.id, createdAt: new Date().toISOString(), demo: true });
    }
    if (addedPhones.length) {
      ds.activities.unshift({ id: `act-${Date.now().toString(36)}x`, type: "customer.linked", message: `${addedPhones.length} شمارهٔ تماس به «${c.name}» اضافه شد`, customerId: c.id, createdAt: new Date().toISOString(), demo: true });
    }
    if (mergedCustom) {
      const before = JSON.stringify(c.customValues ?? {});
      const after = JSON.stringify(mergedCustom);
      c.customValues = mergedCustom;
      if (before !== after) {
        c.customValuesHistory = [...(c.customValuesHistory ?? []), { at: new Date().toISOString(), by: actorName, values: mergedCustom }].slice(-20);
      }
    }
    if (addNote) c.notes.push(`${new Date().toLocaleDateString("fa-IR")}: ${addNote}`);
    return c;
  });
  return updated ? ok(updated) : notFound("مشتری");
});
