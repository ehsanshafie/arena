"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { VisitPlanner } from "@/components/visit-planner/VisitPlanner";
import { Spinner } from "@/components/ui";
import { useAuth } from "@/lib/store/auth";
function Planner() {
  const user = useAuth(s => s.user), params = useSearchParams();
  return user ? <VisitPlanner key={`${user.id}-${params.get("date") ?? ""}-${params.get("visitor") ?? ""}`} user={user} initialDate={params.get("date") ?? undefined} initialVisitorId={params.get("visitor") ?? undefined} /> : null;
}
export default function Page() { return <Suspense fallback={<Spinner label="در حال آماده‌سازی برنامه…" />}><Planner /></Suspense>; }
