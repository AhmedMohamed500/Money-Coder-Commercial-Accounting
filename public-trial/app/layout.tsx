import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./style.css";
import "./guided.css";
import "./orange-landing.css";
import "./orange-workspace.css";

export const metadata: Metadata = {
  title: "Money Coder | المحاسبة التجارية",
  description: "تجربة محاسبية مجانية ببيانات افتراضية محفوظة محليًا في المتصفح.",
  icons: { icon: "/brand-icon.svg" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="ar" dir="rtl"><body>{children}</body></html>;
}
