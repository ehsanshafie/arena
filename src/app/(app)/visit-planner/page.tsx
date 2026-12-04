"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ProjectCalendar } from "@/components/calendar/ProjectCalendar";
import { Spinner } from "@/components/ui";
import { useAuth } from "@/lib/store/auth";
function Calendar() {
  const user = useAuth(s => s.user), params=useSearchParams(), date=params.get("date") ?? undefined;
  return user ? <ProjectCalendar key={`${user.id}-${date ?? ""}`} user={user} initialDate={date} /> : null;
}
export default function CalendarPage() { return <Suspense fallback={<Spinner label="در حال آماده‌سازی تقویم…" />}><Calendar /></Suspense>; }
