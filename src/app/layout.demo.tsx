import type { CSSProperties } from "react";
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Money Coder | المحاسبة التجارية الذكية", template: "%s | Money Coder" },
  description: "منصة تأسيس وإدارة ملفات الشركات ومكاتب المحاسبة بصلاحيات واضحة وعزل آمن للبيانات.",
  icons: { icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23071a35'/%3E%3Cpath d='M17 43V21h8l7 11 7-11h8v22h-7V31l-8 12-8-12v12z' fill='%23e7b84b'/%3E%3C/svg%3E" },
};

const localFonts = {
  "--font-display": "Arial, Tahoma, sans-serif",
  "--font-body": "Arial, Tahoma, sans-serif",
} as CSSProperties;

export default function DemoRootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl" style={localFonts}>
      <body>{children}</body>
    </html>
  );
}
