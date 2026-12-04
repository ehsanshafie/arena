"use client";
import { useAuth } from "@/lib/store/auth";
import { VisitorDashboard } from "@/components/dashboard/VisitorDashboard";
import { ManagementDashboard } from "@/components/dashboard/ManagementDashboard";

export default function DashboardPage() {
  const user = useAuth(s => s.user);
  if (!user) return null;
  return user.role === "visitor" ? <VisitorDashboard /> : <ManagementDashboard key={user.id} user={user} />;
}
