import { Skeleton } from "@/components/ui";

export default function Loading() {
  return (
    <div role="status" aria-label="در حال بارگذاری صفحه" className="space-y-5">
      <span className="sr-only">در حال بارگذاری صفحه…</span>
      <Skeleton className="h-7 w-44" />
      <Skeleton className="h-4 w-64 max-w-full" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" />)}
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}
