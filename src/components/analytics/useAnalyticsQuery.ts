"use client";
// ─── Authenticated analytics queries ─────────────────────────────────────────
// The analytics screens must go through the typed API client, never raw fetch:
// the client attaches the demo identity header (x-demo-user-id), the request id,
// the shared error model and the session-expiry recovery. A raw fetch() here means
// an anonymous request and a 401 for every logged-in user.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/infrastructure/api/client";
import type { FilterState } from "@/components/analytics/FilterBar";

/** Only defined, non-empty values are sent; the API client drops undefined/"" too. */
export function analyticsParams(state: FilterState, extra?: Record<string, string | undefined>): Record<string, string> {
  const params: Record<string, string> = {};
  Object.entries(state).forEach(([key, value]) => { if (value) params[key] = String(value); });
  Object.entries(extra ?? {}).forEach(([key, value]) => { if (value) params[key] = String(value); });
  return params;
}

export function useAnalyticsQuery<T>(payload: "dashboard" | "reports", state: FilterState, extra?: Record<string, string | undefined>) {
  const params = useMemo(() => analyticsParams(state, extra), [state, extra]);
  const key = useMemo(() => JSON.stringify(params), [params]);
  return useQuery<T>({
    queryKey: ["analytics", payload, key],
    queryFn: async () => (await api.get<T>(`/analytics/${payload}`, params)).data,
    staleTime: 30_000,
    placeholderData: previous => previous,
  });
}
