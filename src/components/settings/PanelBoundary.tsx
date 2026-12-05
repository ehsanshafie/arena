"use client";
// --- Panel error boundary ---
// The settings page is a long list of independent cards. A single card that throws used to
// take the whole route down: the manager clicked the company-location / shift entry and got the
// route-level failure, with no way to tell which card broke. This boundary keeps the failure
// local, names the card, and shows the real error text so a report is actionable.
import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button, Card } from "@/components/ui";

interface Props {
  title: string;
  children: ReactNode;
}
interface State {
  error: Error | null;
}

export class PanelBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[settings] panel failed to render:", this.props.title, error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <Card className="border-rose-200 p-4">
        <div className="flex items-start gap-2.5">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-rose-600" />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-extrabold text-rose-900">
              {"کارت «" + this.props.title + "» باز نشد"}
            </p>
            <p className="mt-0.5 text-[10px] leading-5 text-rose-800">
              بقیهٔ تنظیمات سالم است؛ فقط همین بخش خطا داد. اگر بعد از بازخوانی صفحه هم تکرار شد، متن خطای زیر را برای پشتیبانی بفرستید.
            </p>
            <p dir="ltr" className="mt-1.5 break-words rounded-lg bg-rose-50 px-2 py-1 font-mono text-[9.5px] leading-4 text-rose-700">
              {error.message || String(error)}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Button size="sm" variant="secondary" onClick={() => this.setState({ error: null })}>
                <RotateCcw size={12} />تلاش دوباره
              </Button>
              <Button size="sm" variant="secondary" onClick={() => window.location.reload()}>
                بازخوانی صفحه
              </Button>
            </div>
          </div>
        </div>
      </Card>
    );
  }
}
