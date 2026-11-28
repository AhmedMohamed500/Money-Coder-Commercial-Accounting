"use client";

import { useDemo } from "./demo-provider";
import { translateDemoText } from "@/i18n/demo/translate";

export function useDemoText() {
  const { state } = useDemo();
  const mode = state.displayMode;
  function text(value: string): string;
  function text(value: string | null | undefined): string | null | undefined;
  function text(value: string | null | undefined) {
    return translateDemoText(mode, value);
  }
  return text;
}

export function useDemoFormats() {
  const { state } = useDemo();
  const locale = state.displayMode === "EN" ? "en-US" : "ar-EG";
  const currency = state.organizations.find(item => item.id === state.currentOrganizationId)?.currency ?? "EGP";
  return {
    money(value: number, displayCurrency: string = currency) {
      return new Intl.NumberFormat(locale, { style: "currency", currency: displayCurrency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value / 100);
    },
    dateTime(value: string) {
      // The prerender and the browser must display the same synthetic timestamp.
      return new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }).format(new Date(value));
    },
  };
}
