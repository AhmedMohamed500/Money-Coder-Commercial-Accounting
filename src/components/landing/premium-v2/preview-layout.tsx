import type { Metadata } from "next";
import { metadata as baseMetadata } from "@/app/layout";

export { default } from "@/app/layout";

export const metadata: Metadata = {
  ...baseMetadata,
  robots: { index: false, follow: false },
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23071a35'/%3E%3Cpath d='M17 43V21h8l7 11 7-11h8v22h-7V31l-8 12-8-12v12z' fill='%23e7b84b'/%3E%3C/svg%3E",
  },
};
