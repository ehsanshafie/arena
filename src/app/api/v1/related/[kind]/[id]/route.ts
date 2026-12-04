import { NextRequest } from "next/server";
import { ok, notFound, withErrors } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/server-auth";
import { demoStore } from "@/infrastructure/mock/store";
import { relatedDocuments, type DocumentKind } from "@/lib/related-documents";
export const GET = withErrors(async (req:NextRequest, ctx:{params:Promise<{kind:string;id:string}>}) => {
  const auth=requireAuth(req); if("response" in auth) return auth.response;
  const {kind,id}=await ctx.params;
  const data=relatedDocuments(demoStore.data,auth.session,kind as DocumentKind,id);
  return data ? ok(data) : notFound("سند یا ارتباط");
});
