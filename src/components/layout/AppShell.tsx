"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useAuth, useSidebar } from "@/lib/store/auth";
import { useSimulation } from "@/lib/store/simulation";
import { api } from "@/infrastructure/api/client";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { GlobalSearch } from "./GlobalSearch";
import { cn } from "@/lib/format";
import type { VisitorStatus } from "@/lib/types";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const { collapsed } = useSidebar();
  const [searchOpen, setSearchOpen] = useState(false);
  const hydratedRef = useRef(false);
  const hydrate = useSimulation(s => s.hydrate);
  const hydrated = useSimulation(s => s.hydrated);
  const internalTick = useSimulation(s => s.internalTick);

  // Auth guard (demo)
  useEffect(() => {
    if (user === null) {
      // persist rehydrates asynchronously; give it a tick
      const t = window.setTimeout(() => {
        if (!useAuth.getState().user) router.replace("/login");
      }, 120);
      return () => window.clearTimeout(t);
    }
  }, [user, router]);

  // Ctrl/Cmd + K global search
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearchOpen(v => !v); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // Fetch base data for the simulation engine once
  const visitorsQ = useQuery({ queryKey: ["sim-visitors"], queryFn: () => api.get<Array<{ id: string; name: string; initials: string; avatarColor: string; phone: string; status: VisitorStatus; territoryIds: string[]; title: string }>>("/visitors", { per_page: 50 }).then(r => r.data), staleTime: Infinity, enabled: !!user });
  const customersQ = useQuery({ queryKey: ["sim-customers"], queryFn: () => api.get<Array<{ id: string; name: string; lat: number | null; lng: number | null }>>("/customers", { per_page: 200, has_location: 1 }).then(r => r.data), staleTime: Infinity, enabled: !!user });
  const routesQ = useQuery({ queryKey: ["sim-routes"], queryFn: () => api.get<Array<{ id: string; name: string; visitorId: string; stops: Array<{ customerId: string; sequence: number }> }>>("/routes", { per_page: 50 }).then(r => r.data), staleTime: Infinity, enabled: !!user });

  useEffect(() => {
    if (hydratedRef.current || hydrated) return;
    if (visitorsQ.data && customersQ.data && routesQ.data) {
      hydratedRef.current = true;
      hydrate({ visitors: visitorsQ.data, customers: customersQ.data, routes: routesQ.data });
    }
  }, [visitorsQ.data, customersQ.data, routesQ.data, hydrated, hydrate]);

  // Single simulation interval for the whole app session
  useEffect(() => {
    const t = window.setInterval(() => useSimulation.getState().internalTick(), 1000);
    return () => window.clearInterval(t);
  }, []);

  // Scroll to top on navigation
  useEffect(() => { document.querySelector("#app-main")?.scrollTo({ top: 0 }); }, [pathname]);

  if (!user) return <div className="grid min-h-screen place-items-center bg-[#f3f5f4] text-sm text-slate-400">در حال بررسی نشست…</div>;

  return (
    <div className="min-h-screen bg-[#f3f5f4]">
      <Sidebar role={user.role} />
      <Topbar onOpenSearch={() => setSearchOpen(true)} />
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <main id="app-main" className={cn("relative pt-16 transition-all duration-300 h-screen overflow-y-auto", collapsed ? "mr-[72px]" : "mr-[248px]")}>
        <div className="mx-auto max-w-[1680px] p-4 lg:p-5">{children}</div>
      </main>
    </div>
  );
}
