import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, created, withErrors, parseBody, fail } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { settingsManageGate } from "@/lib/server-auth";

export const GET = withErrors(async () => {
  const ds = demoStore.data;
  const fields = [...ds.customerFieldDefinitions].sort((a, b) =>
    a.groupId.localeCompare(b.groupId) || a.displayOrder - b.displayOrder);
  const groups = [...ds.customerFieldGroups].sort((a, b) => a.displayOrder - b.displayOrder);
  return ok({ groups, fields });
});

const createSchema = z.object({
  groupId: z.string().min(1),
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{1,40}$/, "کلید باید با حرف شروع شود و فقط شامل حروف انگلیسی/اعداد/_ باشد"),
  label: z.string().min(2).max(80),
  description: z.string().max(200).default(""),
  placeholder: z.string().max(80).default(""),
  type: z.enum(["text","textarea","number","decimal","currency","percent","select","multiSelect","boolean","date","datetime","phone","email","url","address","gps","brand","product","productCategory","rating","image","file"]),
  required: z.boolean().default(false),
  options: z.array(z.object({ value: z.string().min(1), label: z.string().min(1) })).max(200).default([]),
  displayOrder: z.number().int().min(0).optional(),
  searchable: z.boolean().default(true),
  reportable: z.boolean().default(true),
  appliesTo: z.enum(["all", "retail", "project"]).default("all"),
});

export const POST = withErrors(async (req: NextRequest) => {
  const gate = settingsManageGate(req); if (gate) return gate;
  const parsed = await parseBody(req, createSchema);
  if ("response" in parsed) return parsed.response;
  const d = parsed.data;
  const ds = demoStore.data;
  if (!ds.customerFieldGroups.some(g => g.id === d.groupId)) return fail(422, "UNKNOWN_GROUP", "گروه فیلد یافت نشد");
  if (ds.customerFieldDefinitions.some(f => f.key === d.key)) return fail(409, "KEY_TAKEN", `کلید «${d.key}» قبلاً استفاده شده است`);
  if (["select", "multiSelect", "brand", "productCategory", "product"].includes(d.type) && d.options.length === 0)
    return fail(422, "OPTIONS_REQUIRED", "برای این نوع فیلد حداقل یک گزینه لازم است");
  const def = demoStore.mutate(d2 => {
    const order = d.displayOrder ?? Math.max(0, ...d2.customerFieldDefinitions.filter(f => f.groupId === d.groupId).map(f => f.displayOrder)) + 1;
    const f = {
      id: `fld-${Date.now().toString(36)}`, groupId: d.groupId, key: d.key, label: d.label,
      description: d.description, placeholder: d.placeholder, type: d.type,
      required: d.required, active: true, options: d.options,
      displayOrder: order, searchable: d.searchable, reportable: d.reportable, appliesTo: d.appliesTo,
    };
    d2.customerFieldDefinitions.push(f);
    return f;
  });
  return created(def);
});
