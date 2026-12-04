import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./style.css";
import "./guided.css";

export const metadata: Metadata = {
  title: "Money Coder | Accounting Sandbox",
  description: "تجربة محاسبية مجانية ببيانات افتراضية محفوظة محليًا في المتصفح.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="ar" dir="rtl"><body>{children}</body></html>;
}
