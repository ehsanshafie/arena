"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/store/auth";
import { ToastProvider } from "@/components/ui";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 } },
  }));
  useEffect(() => {
    let queued = false;
    const refresh = () => {
      if (queued) return;
      queued = true;
      queueMicrotask(() => { queued = false; void client.invalidateQueries({}, { cancelRefetch: false }); });
    };
    const unsubscribe = useAuth.subscribe((state, previous) => { if (state.user?.id !== previous.user?.id) client.clear(); });
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("cheraghestan-data-changed");
    const localChange = () => { refresh(); channel?.postMessage("changed"); };
    if (channel) channel.onmessage = event => { if (event.data === "changed") refresh(); };
    window.addEventListener("demo:data-changed", localChange);
    return () => { window.removeEventListener("demo:data-changed", localChange); channel?.close(); unsubscribe(); };
  }, [client]);
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}
