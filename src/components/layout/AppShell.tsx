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
import { MobileNavigation } from "./MobileNavigation";
import { AccessGuard } from "@/components/access/AccessGuard";
import { cn } from "@/lib/format";
import type { VisitorStatus } from "@/lib/types";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const { collapsed } = useSidebar();
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // Closing the drawer belongs to navigation; keep it derived instead of an effect.
  const [navPath, setNavPath] = useState(pathname);
  if (navPath !== pathname) {
    setNavPath(pathname);
    if (mobileNavOpen) setMobileNavOpen(false);
  }
  const hydratedRef = useRef(false);
  const hydrate = useSimulation(s => s.hydrate);
  const hydrated = useSimulation(s => s.hydrated);
  const isVisitor = user?.role === "visitor";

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
      if (user?.role === "visitor") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearchOpen(v => !v); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [user?.role]);

  // Fetch base data for the simulation engine once
  const visitorsQ = useQuery({ queryKey: ["sim-visitors"], queryFn: () => api.get<Array<{ id: string; name: string; initials: string; avatarColor: string; phone: string; status: VisitorStatus; territoryIds: string[]; title: string }>>("/visitors", { per_page: 50 }).then(r => r.data), staleTime: Infinity, enabled: !!user && !isVisitor });
  const customersQ = useQuery({ queryKey: ["sim-customers"], queryFn: () => api.get<Array<{ id: string; name: string; lat: number | null; lng: number | null }>>("/customers", { per_page: 200, has_location: 1 }).then(r => r.data), staleTime: Infinity, enabled: !!user && !isVisitor });
  const routesQ = useQuery({ queryKey: ["sim-routes"], queryFn: () => api.get<Array<{ id: string; name: string; visitorId: string; stops: Array<{ customerId: string; sequence: number }> }>>("/routes", { per_page: 50 }).then(r => r.data), staleTime: Infinity, enabled: !!user && !isVisitor });

  useEffect(() => {
    if (isVisitor || hydratedRef.current || hydrated) return;
    if (visitorsQ.data && customersQ.data && routesQ.data) {
      hydratedRef.current = true;
      hydrate({ visitors: visitorsQ.data, customers: customersQ.data, routes: routesQ.data });
    }
  }, [visitorsQ.data, customersQ.data, routesQ.data, hydrated, hydrate, isVisitor]);

  // Simulation data is for operations dashboards only; never run it in a visitor session.
  useEffect(() => {
    if (!user || isVisitor) return;
    const t = window.setInterval(() => useSimulation.getState().internalTick(), 1000);
    return () => window.clearInterval(t);
  }, [user, isVisitor]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setMobileNavOpen(false); };
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKeyDown); document.body.style.overflow = ""; };
  }, [mobileNavOpen]);

  // Scroll to top on navigation
  useEffect(() => { document.querySelector("#app-main")?.scrollTo({ top: 0 }); }, [pathname]);

  if (!user) return <div className="grid min-h-screen place-items-center bg-[#f3f5f4] text-sm text-slate-400">در حال بررسی نشست…</div>;

  return (
    <div className="min-h-screen bg-[#f3f5f4]">
      <Sidebar role={user.role} mobileOpen={mobileNavOpen} onCloseMobile={() => setMobileNavOpen(false)} />
      {mobileNavOpen && <button type="button" aria-label="بستن منو" onClick={() => setMobileNavOpen(false)} className="fixed inset-0 z-40 bg-slate-950/45 backdrop-blur-[1px] md:hidden" />}
      <Topbar onOpenSearch={() => setSearchOpen(true)} onOpenMenu={() => setMobileNavOpen(true)} />
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <main id="app-main" className={cn("relative h-[100dvh] overflow-y-auto pt-16 pb-20 transition-[margin] duration-300 md:pb-0", collapsed ? "md:mr-[72px]" : "md:mr-[248px]")}>
        {/* `min-w-0` + `overflow-x-hidden`: a single wide child (chart, table) must scroll
            inside its own card instead of widening every card and creating a page-level
            horizontal scrollbar — the classic mobile breakage on the commission screens. */}
        <div className="mx-auto min-w-0 max-w-[1680px] overflow-x-hidden p-3 sm:p-4 lg:p-6"><AccessGuard />{children}</div>
      </main>
      <MobileNavigation role={user.role} onOpenMenu={() => setMobileNavOpen(true)} />
    </div>
  );
}
