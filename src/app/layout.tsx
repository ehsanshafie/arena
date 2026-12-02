import type { Metadata } from "next";
import "@fontsource/vazirmatn/400.css";
import "@fontsource/vazirmatn/500.css";
import "@fontsource/vazirmatn/600.css";
import "@fontsource/vazirmatn/700.css";
import "@fontsource/vazirmatn/800.css";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "چراغستان | پلتفرم مدیریت فروش میدانی و ویزیتوری",
  description: "سامانه مدیریت فروش میدانی، ویزیتوری، حضور و غیاب، مسیریابی و عملیات فروش شرکت پخش الکتریک چراغستان — نسخه نمایشی (DEMO)",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body className="font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
