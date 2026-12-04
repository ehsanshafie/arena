"use client";
import { VisitPlanner } from "@/components/visit-planner/VisitPlanner";
import { useAuth } from "@/lib/store/auth";
export default function VisitPlannerPage() {
  const user = useAuth(s => s.user);
  return user ? <VisitPlanner key={user.id} user={user} /> : null;
}
