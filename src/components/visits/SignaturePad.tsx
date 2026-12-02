"use client";
// Signature capture on a plain canvas. Emits a PNG data URL on pointer-up (null when cleared).
import { useEffect, useRef, useState } from "react";
import { Eraser, PenLine } from "lucide-react";

export function SignaturePad({ onChange, disabled }: { onChange: (dataUrl: string | null) => void; disabled?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const hasInk = useRef(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.lineWidth = 2.2; ctx.lineCap = "round"; ctx.strokeStyle = "#1e293b";
  }, []);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) * (canvas.width / rect.width), y: (e.clientY - rect.top) * (canvas.height / rect.height) };
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true; hasInk.current = true; setTouched(true);
    const ctx = canvasRef.current!.getContext("2d")!;
    const p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || disabled) return;
    const ctx = canvasRef.current!.getContext("2d")!;
    const p = pos(e); ctx.lineTo(p.x, p.y); ctx.stroke();
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (hasInk.current && canvasRef.current) onChange(canvasRef.current.toDataURL("image/png"));
  };
  const clear = () => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    hasInk.current = false; setTouched(false); onChange(null);
  };

  return (
    <div className="mt-1">
      <div className="relative overflow-hidden rounded-xl border border-dashed border-slate-300 bg-white" dir="ltr">
        <canvas ref={canvasRef} width={560} height={150}
          className="h-36 w-full touch-none" aria-label="صفحهٔ امضا"
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />
        {!touched && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center gap-1.5 text-[11px] text-slate-300">
            <PenLine size={14} />امضای خود را اینجا رسم کنید
          </span>
        )}
      </div>
      <button type="button" onClick={clear} disabled={disabled} className="mt-1 flex items-center gap-1 text-[9px] font-semibold text-slate-400 hover:text-rose-500"><Eraser size={11} />پاک کردن امضا</button>
    </div>
  );
}
