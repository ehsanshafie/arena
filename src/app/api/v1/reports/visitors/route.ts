import { NextRequest } from "next/server";
import { ok, withErrors } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { haversineKm } from "@/lib/format";

export const GET = withErrors(async (_req: NextRequest) => {
  const ds = demoStore.data;
  const HQ = { lat: 32.6721, lng: 51.7005 };
  const visitors = ds.users.filter(u => u.role === "visitor").map(v => {
    const visits = ds.visits.filter(x => x.visitorId === v.id);
    const completed = visits.filter(x => x.status === "completed").length;
    const missed = visits.filter(x => x.status === "missed").length;
    const orders = ds.orders.filter(o => o.visitorId === v.id && o.status !== "cancelled" && o.status !== "rejected");
    const sales = orders.reduce((s, o) => s + o.total, 0);
    const track = ds.locations.filter(l => l.visitorId === v.id);
    let distanceKm = 0;
    for (let i = 1; i < track.length; i++) distanceKm += haversineKm(track[i - 1], track[i]);
    const attendance = ds.attendance.filter(a => a.visitorId === v.id);
    const hours = attendance.reduce((s, a) => s + (a.checkIn && a.checkOut ? (new Date(a.checkOut).getTime() - new Date(a.checkIn).getTime() - a.breakMinutes * 60000) / 3600000 : 0), 0);
    return {
      visitorId: v.id, name: v.name, status: v.status,
      visits: visits.length, completed, missed,
      conversionRate: visits.length ? Math.round((completed / visits.length) * 100) : 0,
      orders: orders.length, sales,
      avgOrderValue: orders.length ? Math.round(sales / orders.length) : 0,
      distanceKm: Math.round(distanceKm * 10) / 10,
      workingHours: Math.round(hours * 10) / 10,
    };
  }).sort((a, b) => b.sales - a.sales);
  return ok({ visitors });
});
