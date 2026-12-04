// Demo login — issues a demo token. NOT production authentication.
// Production: Laravel Sanctum (see docs/LARAVEL.md § Auth). Demo credentials only exist when
// DEMO_AUTH_ENABLED != "false" and the mock provider is active.
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseBody, withErrors, fail } from "@/lib/api-helpers";
import { DEMO_ACCOUNTS } from "@/lib/permissions";
import { demoStore } from "@/infrastructure/mock/store";
import { checkLoginThrottle, issueDemoToken, setDemoAuthCookie } from "@/lib/server-auth";

const schema = z.object({ username: z.string().min(3).max(120), password: z.string().min(4).max(200) });

export const POST = withErrors(async (req: NextRequest) => {
  if ((process.env.DATA_PROVIDER ?? "mock").toLowerCase() !== "mock" || process.env.DEMO_AUTH_ENABLED === "false") {
    return fail(403, "DEMO_DISABLED", "ورود آزمایشی غیرفعال است؛ از سیستم احراز هویت سازمانی استفاده کنید");
  }
  const throttleKey = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const throttle = checkLoginThrottle(throttleKey);
  if (!throttle.allowed) {
    return fail(429, "LOGIN_THROTTLED", `تلاش‌های ناموفق زیاد؛ ${throttle.retryAfterSec} ثانیه دیگر دوباره تلاش کنید`);
  }
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const account = DEMO_ACCOUNTS.find(a => a.username === parsed.data.username && a.password === parsed.data.password);
  if (!account) return fail(401, "INVALID_CREDENTIALS", "نام کاربری یا رمز عبور اشتباه است");
  const user = demoStore.data.users.find(u => u.id === account.userId)!;
  const token = issueDemoToken(user.id);
  const response = ok({
    user: { id: user.id, name: user.name, role: user.role, title: user.title, phone: user.phone, avatarColor: user.avatarColor, initials: user.initials },
    token,
    demo: true,
  });
  return setDemoAuthCookie(response, token, req);
});
