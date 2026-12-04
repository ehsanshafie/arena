"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Zap, Loader2, ShieldCheck, MapPinned, Users, ClipboardCheck, LockKeyhole } from "lucide-react";
import { api, setDemoAuthToken } from "@/infrastructure/api/client";
import { useAuth } from "@/lib/store/auth";
import { DEMO_ACCOUNTS } from "@/lib/permissions";
import { Button, DemoBadge, useToast } from "@/components/ui";
import type { AuthUser } from "@/lib/store/auth";

const schema = z.object({ username: z.string().min(3, "نام کاربری را وارد کنید"), password: z.string().min(4, "رمز عبور را وارد کنید") });
type FormValues = z.infer<typeof schema>;

export default function LoginPage() {
  const router = useRouter();
  const login = useAuth(s => s.login);
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  useEffect(() => { setSessionExpired(new URLSearchParams(window.location.search).get("session") === "expired"); }, []);
  const { register, handleSubmit, setValue, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(schema), defaultValues: { username: "gm@cheraghestan.ir", password: "demo1234" },
  });

  const onSubmit = async (values: FormValues) => {
    setLoading(true);
    try {
      const { data } = await api.post<{ user: AuthUser; token: string }>("/auth/login", values);
      setDemoAuthToken(data.token);
      login(data.user, data.token);
      toast(`خوش آمدید، ${data.user.name}`, "success");
      router.replace("/dashboard");
    } catch (err) {
      toast(err instanceof Error ? err.message : "خطا در ورود", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Brand panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#12312a] p-10 text-white lg:flex">
        <div className="pointer-events-none absolute -left-40 -top-40 h-96 w-96 rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 right-10 h-96 w-96 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-amber-400 to-amber-500 shadow-lg">
            <Zap size={22} className="text-[#12312a]" fill="currentColor" />
          </div>
          <div>
            <div className="text-xl font-extrabold">چراغستان</div>
            <div className="text-[10px] font-medium tracking-widest text-emerald-200/60">CHERAGHESTAN ELECTRICAL WHOLESALE</div>
          </div>
        </div>
        <div className="relative">
          <h1 className="text-3xl font-extrabold leading-[1.7] text-white">پلتفرم مدیریت<br /><span className="text-amber-400">فروش میدانی و ویزیتوری</span></h1>
          <p className="mt-4 max-w-md text-[13px] leading-7 text-emerald-100/70">مدیریت کامل عملیات فروش میدانی: ردیابی زنده ویزیتورها روی نقشه، برنامه‌ریزی مسیر، حضور و غیاب GPS، سفارش‌گیری و تحلیل عملکرد — یکپارچه و در لحظه.</p>
          <div className="mt-8 grid grid-cols-3 gap-3">
            {[
              { icon: MapPinned, label: "نقشه زنده عملیات", sub: "۱۲ ویزیتور در حال پخش" },
              { icon: Users, label: "۱۵۰ مشتری فعال", sub: "۸ قلمرو فروش در اصفهان" },
              { icon: ClipboardCheck, label: "مدیریت ویزیت", sub: "چرخه کامل تا تحویل سفارش" },
            ].map(({ icon: Icon, label, sub }) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                <Icon size={20} className="text-amber-400" />
                <div className="mt-2 text-[11px] font-extrabold">{label}</div>
                <div className="mt-0.5 text-[9px] leading-4 text-emerald-100/50">{sub}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="relative text-[10px] text-emerald-100/40">شرکت پخش لوازم الکتریکی چراغستان · اصفهان · نسخه نمایشی داخلی</div>
      </div>

      {/* Login form */}
      <div className="flex items-center justify-center bg-[#f3f5f4] p-6">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-2 lg:hidden">
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-amber-400"><Zap size={18} className="text-[#12312a]" fill="currentColor" /></div>
              <span className="text-lg font-extrabold text-slate-800">چراغستان</span>
            </div>
            <DemoBadge />
          </div>
          {sessionExpired && <div role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-6 text-amber-900">نشست قبلی معتبر نیست یا منقضی شده است؛ با حساب کاربری خود دوباره وارد شوید.</div>}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-pop">
            <div className="flex items-center gap-2.5">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700"><LockKeyhole size={19} /></div>
              <div>
                <h2 className="text-base font-extrabold text-slate-800">ورود به پنل مدیریت</h2>
                <p className="text-[11px] text-slate-400">ورود نمایشی — اتصال به Laravel در نسخه تولید</p>
              </div>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4">
              <div>
                <label htmlFor="username" className="mb-1 block text-[11px] font-bold text-slate-600">نام کاربری</label>
                <input id="username" autoComplete="username" dir="ltr" {...register("username")}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-left text-[13px] outline-none focus:border-brand-500 focus:bg-white" />
                {errors.username && <p className="mt-1 text-[10px] text-rose-600">{errors.username.message}</p>}
              </div>
              <div>
                <label htmlFor="password" className="mb-1 block text-[11px] font-bold text-slate-600">رمز عبور</label>
                <input id="password" type="password" autoComplete="current-password" dir="ltr" {...register("password")}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-left text-[13px] outline-none focus:border-brand-500 focus:bg-white" />
                {errors.password && <p className="mt-1 text-[10px] text-rose-600">{errors.password.message}</p>}
              </div>
              <Button type="submit" size="lg" className="w-full" disabled={loading}>
                {loading ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                ورود به سامانه
              </Button>
            </form>

            <div className="mt-5 border-t border-slate-100 pt-4">
              <div className="mb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">حساب‌های نمایشی (رمز: demo1234)</div>
              <div className="space-y-1.5">
                {DEMO_ACCOUNTS.map(acc => (
                  <button key={acc.username} onClick={() => { setValue("username", acc.username); setValue("password", acc.password); }}
                    className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2 text-right transition-all hover:border-brand-300 hover:bg-brand-50">
                    <span className="text-[11px] font-bold text-slate-700">{acc.label}</span>
                    <span dir="ltr" className="text-[9px] text-slate-400">{acc.username}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          <p className="mt-4 text-center text-[9px] leading-5 text-slate-400">این ورود صرفاً نمایشی است و امنیت واقعی تولید را تأمین نمی‌کند. احراز هویت نهایی بر عهده بک‌اند Laravel خواهد بود.</p>
        </div>
      </div>
    </div>
  );
}
