import type { KeyboardEvent } from "react";

/** Activate the adjacent visual tab and keep focus in the tab list. */
export function handleDemoTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number, select: (next: number) => void) {
  const tabs = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  if (!tabs?.length) return;
  const direction = window.getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
  let next: number;
  switch (event.key) {
    case "Home": next = 0; break;
    case "End": next = tabs.length - 1; break;
    case "ArrowLeft": next = (index - direction + tabs.length) % tabs.length; break;
    case "ArrowRight": next = (index + direction + tabs.length) % tabs.length; break;
    default: return;
  }
  event.preventDefault();
  select(next);
  tabs[next].focus();
}
