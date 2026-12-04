"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ChevronDown, LayoutDashboard, Menu, X } from "lucide-react";
import { Brand } from "./brand";

const links=[["top","الرئيسية"],["features","المزايا"],["reports","التقارير المالية"],["solutions","الحلول"],["experience","طرق العمل"],["support","الدعم"]];
export function OrangeNav(){
  const [open,setOpen]=useState(false);
  const [active,setActive]=useState("top");
  useEffect(()=>{
    const hash=()=>setActive(window.location.hash.slice(1)||"top");
    window.addEventListener("hashchange",hash);
    const observer=typeof IntersectionObserver==="undefined"||window.matchMedia("(prefers-reduced-motion: reduce)").matches?null:
      new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{
        if(!isIntersecting)return;
        target.animate([{opacity:.65,transform:"translateY(9px)"},{opacity:1,transform:"none"}],{duration:370,easing:"ease-out"});
        observer?.unobserve(target);
      }),{threshold:.18});
    for(const section of document.querySelectorAll("[data-v3-reveal]"))observer?.observe(section);
    return()=>{window.removeEventListener("hashchange",hash);observer?.disconnect();};
  },[]);
  return <header className="v3-header">
    <div className="v3-header-inner v3-wrap">
      <a href="#top" aria-label="Money Coder — الرئيسية"><Brand subtitle="Commercial Accounting"/></a>
      <button type="button" className="v3-mobile-toggle" aria-controls="v3-header-links" aria-expanded={open}
        aria-label={open?"إغلاق القائمة":"فتح القائمة"} onClick={()=>setOpen(!open)}>{open?<X aria-hidden/>:<Menu aria-hidden/>}</button>
      <nav id="v3-header-links" aria-label="أقسام الموقع" data-open={open} onKeyDown={event=>{if(event.key==="Escape")setOpen(false);}}>
        {links.map(([id,label])=><a key={id} href={"#"+id} aria-current={active===id?"location":undefined}
          onClick={()=>{setActive(id);setOpen(false);}}>{label}{(id==="features"||id==="solutions")&&<ChevronDown aria-hidden/>}</a>)}
      </nav>
      <div className="v3-header-actions"><a className="v3-btn v3-btn-outline" href="/trial"><LayoutDashboard aria-hidden/> مساحة العمل</a>
        <a className="v3-btn v3-btn-primary" href="/trial">ابدأ التجربة المجانية <ArrowLeft aria-hidden/></a></div>
    </div>
  </header>;
}
