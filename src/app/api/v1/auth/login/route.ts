import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseBody, withErrors, fail } from "@/lib/api-helpers";
import { DEMO_ACCOUNTS } from "@/lib/permissions";
import { demoStore } from "@/infrastructure/mock/store";

const schema = z.object({ username: z.string().min(3), password: z.string().min(4) });

export const POST = withErrors(async (req: NextRequest) => {
  const parsed = await parseBody(req, schema);
  if ("response" in parsed) return parsed.response;
  const account = DEMO_ACCOUNTS.find(a => a.username === parsed.data.username && a.password === parsed.data.password);
  if (!account) return fail(401, "INVALID_CREDENTIALS", "نام کاربری یا رمز عبور اشتباه است");
  const user = demoStore.data.users.find(u => u.id === account.userId)!;
  return ok({
    user: { id: user.id, name: user.name, role: user.role, title: user.title, phone: user.phone, avatarColor: user.avatarColor, initials: user.initials },
    token: `demo-token-${user.id}`,
    demo: true,
  });
});
