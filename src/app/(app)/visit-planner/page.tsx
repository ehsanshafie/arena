"use client";
import { ProjectCalendar } from "@/components/calendar/ProjectCalendar";
import { useAuth } from "@/lib/store/auth";
export default function CalendarPage() {
  const user = useAuth(s => s.user);
  return user ? <ProjectCalendar key={user.id} user={user} /> : null;
}
