"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";

export function MobileNavigation({ actions, links }: { actions: ReactNode; links: ReadonlyArray<readonly [string, string]> }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  return <div className="mc3-mobile" onKeyDown={event => {
    if (event.key === "Escape" && open) {
      setOpen(false);
      toggle.current?.focus();
    }
  }}>
    <button ref={toggle} className="mc3-menu-toggle" type="button" aria-expanded={open}
      aria-controls="mc3-mobile-menu" aria-label={open ? "إغلاق القائمة" : "فتح القائمة"}
      onClick={() => setOpen(value => !value)}>{open ? <X aria-hidden /> : <Menu aria-hidden />}</button>
    <div id="mc3-mobile-menu" className="mc3-mobile-drop" data-open={open} inert={!open}
      onClick={event => { if ((event.target as HTMLElement).closest("a")) setOpen(false); }}>
      <div><nav aria-label="القائمة الرئيسية على الهاتف">
        {links.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
      </nav><div className="mc3-mobile-actions">{actions}</div></div>
    </div>
  </div>;
}

export function LandingReveal() {
  useEffect(() => {
    if (!window.IntersectionObserver || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const items = [...document.querySelectorAll<HTMLElement>(".mc3 [data-reveal]")];
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        entry.target.removeAttribute("data-reveal-pending");
        observer.unobserve(entry.target);
      }
    });
    for (const item of items) if (item.getBoundingClientRect().top >= window.innerHeight) {
      item.setAttribute("data-reveal-pending", "");
      observer.observe(item);
    }
    return () => {
      observer.disconnect();
      items.forEach(item => item.removeAttribute("data-reveal-pending"));
    };
  }, []);
  return null;
}
