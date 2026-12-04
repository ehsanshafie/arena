"use client";
// Client-side access helpers — the single place screens ask "may I see / may I change this?".
import { useCallback, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/infrastructure/api/client";
import { useAuth } from "@/lib/store/auth";
import { useAccessStore } from "@/lib/store/access";
import {
  allows, effectiveLevels, featureForPath,
  type AccessLevel, type AccessLevels,
} from "@/lib/access-control";

interface AccessSummary { levels: AccessLevels; canManage: boolean }

/** Merges the server's effective map over the local role baseline. */
function resolveMap(
  role: "general_manager" | "sales_supervisor" | "operations_manager" | "visitor" | null | undefined,
  userId: string | null | undefined,
  remote: AccessLevels | null,
): AccessLevels {
  const baseline = effectiveLevels(role, userId, null);
  return remote ? { ...baseline, ...remote } : baseline;
}

/** Loads the caller's effective levels once per session (React Query caches them). */
export function useAccessSummary() {
  const user = useAuth(s => s.user);
  const setLevels = useAccessStore(s => s.setLevels);
  const cached = useAccessStore(s => s.levels);
  const cachedCanManage = useAccessStore(s => s.canManage);

  const query = useQuery({
    queryKey: ["access-levels", "self", user?.id ?? "anon"],
    queryFn: async (): Promise<AccessSummary> => {
      const { data } = await api.get<{ self: AccessLevels; canManage: boolean }>("/access-levels");
      return { levels: data.self ?? {}, canManage: !!data.canManage };
    },
    enabled: !!user,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (query.data) setLevels(query.data.levels, query.data.canManage);
  }, [query.data, setLevels]);

  const levels = resolveMap(user?.role, user?.id, query.data?.levels ?? cached);
  return { levels, canManage: user?.role === "general_manager" || query.data?.canManage || cachedCanManage, loading: query.isLoading, raw: query.data };
}

/**
 * Primary hook for screens:
 *   const access = useAccess();
 *   access.canView("orders") · access.canEdit("order_create") · access.level("customer_ledger")
 */
export function useAccess() {
  const user = useAuth(s => s.user);
  const { levels, canManage } = useAccessSummary();
  const pathname = usePathname();

  const level = useCallback((feature: string): AccessLevel => levels[feature] ?? "none", [levels]);
  const canView = useCallback((feature: string) => allows(levels[feature], "view"), [levels]);
  const canEdit = useCallback((feature: string) => allows(levels[feature], "edit"), [levels]);

  const routeFeature = useMemo(() => featureForPath(pathname ?? "/", user?.role), [pathname, user?.role]);

  /** Convenience triple for forms: hide primary actions, show a read-only notice. */
  const screen = useMemo(() => {
    const current: AccessLevel = routeFeature ? levels[routeFeature] ?? "none" : "edit";
    return { feature: routeFeature, level: current, readOnly: current === "view", hidden: current === "none" };
  }, [levels, routeFeature]);

  return { user, levels, level, canView, canEdit, canManage, routeFeature, screen };
}

/**
 * Page-level guard: when the current screen is configured as «بدون دسترسی» the user is
 * routed to the first screen they can actually open, so deep links never render
 * restricted content.
 */
export function useAccessGuard() {
  const router = useRouter();
  const { routeFeature, levels, user } = useAccess();
  const allowed = routeFeature ? allows(levels[routeFeature], "view") : true;
  const fallback = useMemo(() => {
    const candidates: Array<[string, string]> = user?.role === "visitor"
      ? [["my_day", "/my-route"], ["visits", "/visits"], ["visit_planner", "/visit-planner"], ["orders", "/orders"], ["tasks", "/tasks"], ["attendance", "/attendance"], ["notifications", "/notifications"]]
      : [["operations_dashboard", "/dashboard"], ["live_map", "/map"], ["customers_list", "/customers"], ["visits", "/visits"], ["orders", "/orders"], ["tasks", "/tasks"], ["notifications", "/notifications"]];
    return candidates.find(([feature]) => allows(levels[feature], "view"))?.[1] ?? "/login";
  }, [levels, user?.role]);
  const redirect = useCallback(() => router.replace(fallback), [router, fallback]);
  return { allowed, fallback, redirect };
}
