import { NextRequest } from "next/server";
import { ok, withErrors } from "@/lib/api-helpers";
import { demoStore } from "@/infrastructure/mock/store";
import { requirePermission } from "@/lib/server-auth";
import { scopeReportData, visitorMetrics } from "@/lib/report-scope";
import { haversineKm } from "@/lib/format";

export const GET = withErrors(async (req: NextRequest) => {
  const auth = requirePermission(req, "reports.view"); if ("response" in auth) return auth.response;
  const ds = scopeReportData(demoStore.data,auth.session);
  const HQ = { lat: 32.6721, lng: 51.7005 };
  const visitors = ds.users.filter(u => u.role === "visitor").map(v => {
    const metrics = visitorMetrics(ds,v.id);
    const track = ds.locations.filter(l => l.visitorId === v.id);
    let distanceKm = 0;
    for (let i = 1; i < track.length; i++) distanceKm += haversineKm(track[i - 1], track[i]);
    const attendance = ds.attendance.filter(a => a.visitorId === v.id);
    const hours = attendance.reduce((s, a) => s + (a.checkIn && a.checkOut ? (new Date(a.checkOut).getTime() - new Date(a.checkIn).getTime() - a.breakMinutes * 60000) / 3600000 : 0), 0);
    return {
      visitorId: v.id, name: v.name, status: v.status,
      visits: metrics.totalVisits, completed: metrics.completedVisits, missed: metrics.missedVisits,
      conversionRate: metrics.conversionRate, orders: metrics.totalOrders,
      sales: metrics.totalSales, avgOrderValue: metrics.avgOrderValue,
      distanceKm: Math.round(distanceKm * 10) / 10,
      workingHours: Math.round(hours * 10) / 10,
    };
  }).sort((a, b) => b.sales - a.sales);
  return ok({ visitors });
});
