"use client";

import { ArrowUpLeft, ChevronDown, ChevronLeft, ChevronRight, Menu, PlayCircle, Search, X } from "lucide-react";
import { useState } from "react";
import Image from "next/image";
import { Brand } from "@/components/public-trial/brand";
import type { InventoryMethod } from "@/application/public-trial/inventory";
import type { Report } from "@/application/public-trial/reports";
import { navigation, previews } from "./content";
import { Money } from "./hero";
import type { CostingExample, ReportKey } from "./data";
import { previewAssets, type PreviewName } from "./preview-assets";

const reportNav: readonly [ReportKey, string, string][] = [
  ["income", "قائمة الدخل", "/trial#report-income"], ["position", "المركز المالي", "/trial#report-position"],
  ["trial", "ميزان المراجعة", "/trial#report-trial"], ["ledger", "دفتر الأستاذ", "/trial#report-ledger"],
  ["journal", "دفتر اليومية", "/trial#report-journal"], ["dashboard", "المؤشرات المالية", "/trial#report-dashboard"],
  ["inventory", "تقارير المخزون", "/trial#inventory"], ["aging", "أعمار الديون", "/trial#commercial"],
];

type Examples = Record<InventoryMethod, CostingExample>;

export function LandingHeader() {
  const [open, setOpen] = useState(false);
  return <header className="v6-header">
    <div className="v6-wrap v6-header-content">
      <a href="#top" className="v6-brand-link" aria-label="Money Coder · الرئيسية" onClick={() => setOpen(false)}><Brand subtitle="Commercial Accounting"/></a>
      <nav id="v6-navigation" className={open ? "v6-nav v6-nav-open" : "v6-nav"} aria-label="التنقل الرئيسي">
        {navigation.map(([title, id]) => <a href={id} key={id} onClick={() => setOpen(false)}>{title}{id === "#modules" && <ChevronDown aria-hidden="true"/>}</a>)}
      </nav>
      <div className="v6-header-actions">
        <a href="#tour" className="v6-btn v6-secondary v6-header-tour" onClick={() => setOpen(false)}><PlayCircle aria-hidden="true"/>شاهد جولة سريعة</a>
        <a href="/trial" className="v6-btn v6-primary">جرّب الآن مجانًا <ArrowUpLeft aria-hidden="true"/></a>
        <button type="button" className="v6-menu" aria-expanded={open} aria-controls="v6-navigation"
          aria-label={open ? "أغلق القائمة" : "افتح القائمة"} onClick={() => setOpen(value => !value)}>
          {open ? <X aria-hidden="true"/> : <Menu aria-hidden="true"/>}
        </button>
      </div>
    </div>
  </header>;
}

export function ProductPreview({ name, alt, portrait = false }: { name: PreviewName; alt: string; portrait?: boolean }) {
  const src = "/connected/" + name + ".webp";
  return <figure className={portrait ? "v6-preview v6-preview-portrait" : "v6-preview"} dir="rtl">
    <figcaption className="v6-preview-bar">
      <small>Money Coder · V5.2+</small>
      <a href={src} target="_blank" rel="noreferrer">عرض الصورة بالحجم الكامل</a>
    </figcaption>
    <Image src={src} {...previewAssets[name]} alt={alt} unoptimized/>
  </figure>;
}

export function ProductShowcase() {
  const [chosen, setChosen] = useState(0);
  const active = previews[chosen];
  const select = (direction: number) => setChosen(value => (value + direction + previews.length) % previews.length);
  return <div>
    <div className="v6-choice-row" role="group" aria-label="اختر شاشة لعرضها">
      {previews.map((preview, index) => <button type="button" key={preview.id} aria-pressed={chosen === index}
        aria-controls="v6-selected-preview" onClick={() => setChosen(index)}>{preview.title}</button>)}
    </div>
    <div className="v6-split v6-showcase" id="v6-selected-preview">
      <div className="v6-feature-copy">
        <div aria-live="polite"><span className="v6-kicker">من مساحة العمل العامة</span><h3>{active.title}</h3><p>{active.text}</p></div>
        <a className="v6-inline" href={active.route}>افتح هذه الوحدة في التجربة <ArrowUpLeft aria-hidden="true"/></a>
        <div className="v6-pager"><button type="button" aria-label="المعاينة السابقة" onClick={() => select(-1)}><ChevronRight aria-hidden="true"/></button>
          <button type="button" aria-label="المعاينة التالية" onClick={() => select(1)}><ChevronLeft aria-hidden="true"/></button></div>
      </div>
      <ProductPreview key={active.id} name={active.image} alt={"لقطة فعلية من وحدة " + active.title + " ببيانات افتراضية"}/>
    </div>
  </div>;
}

function CostingSwitch({ method, onChange, label }: { method: InventoryMethod; onChange(method: InventoryMethod): void; label: string }) {
  return <div role="group" aria-label={label} className="v6-choice-row v6-policy">
    <button type="button" aria-pressed={method === "average"} onClick={() => onChange("average")}>المتوسط المرجّح</button>
    <button type="button" aria-pressed={method === "fifo"} onClick={() => onChange("fifo")}>FIFO · الوارد أولًا يصرف أولًا</button>
  </div>;
}

function ReportTable({ report, label, query = "" }: { report: Report; label: string; query?: string }) {
  const rows = report.rows.filter(row => row.cells.some(cell => String(cell).toLowerCase().includes(query.trim().toLowerCase())));
  return <div className="v6-table-scroll" tabIndex={0} role="region" aria-label={label}>
    <table className="v6-report-table">
      <caption>{label}</caption>
      <thead><tr>{report.columns.map(([name], index) => <th key={name + index} scope="col">{name}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>{row.cells.map((value, column) => {
        const content = typeof value === "number" ? <Money value={value}/> : value;
        return column === 0 ? <th scope="row" key={column}>{content}</th> : <td key={column}>{content}</td>;
      })}</tr>)}</tbody>
    </table>
    {rows.length === 0 && <p className="v6-no-results">لا توجد صفوف تطابق البحث.</p>}
  </div>;
}

export function CostingDemo({ examples }: { examples: Examples }) {
  const [method, setMethod] = useState<InventoryMethod>("average");
  const current = examples[method];
  const label = method === "average" ? "المتوسط المرجّح" : "FIFO";
  return <div className="v6-cost-layout">
    <div className="v6-tx-list">
      <h3>حركة صنف واحد في الدفتر</h3>
      <ol>
        <li><span>الشراء الأول</span><strong><bdi>100 × 50</bdi> ج.م.</strong></li>
        <li><span>الشراء الثاني</span><strong><bdi>100 × 70</bdi> ج.م.</strong></li>
        <li><span>البيع</span><strong><bdi>120 × 100</bdi> ج.م.</strong></li>
      </ol>
      <CostingSwitch method={method} onChange={setMethod} label="اختيار طريقة تقييم العرض"/>
      <a href="/trial#inventory" className="v6-inline">نفّذ المثال في الدفتر التدريبي <ArrowUpLeft aria-hidden="true"/></a>
    </div>
    <div className="v6-cost-result" aria-live="polite" aria-label={"نتائج طريقة " + label}>
      <dl className="v6-cost-metrics">
        {([["إيراد المبيعات", current.sales], ["تكلفة البضاعة المباعة", current.cogs],
          ["قيمة المخزون المتبقي", current.value], ["مجمل الربح", current.gross]] as const).map(([name, value]) =>
          <div key={name}><dt>{name}</dt><dd><Money value={value} suffix/></dd></div>)}
        <div><dt>الكمية المتبقية</dt><dd><bdi>{current.units}</bdi> <small>وحدة</small></dd></div>
      </dl>
      <div className="v6-cost-journal">
        <ReportTable label="قيد فاتورة البيع · DEMO-S01" report={{
          columns: [["الحساب", "Account"], ["مدين", "Debit"], ["دائن", "Credit"]],
          rows: current.lines.map(row => ({ cells: [row.label, row.debit, row.credit] })),
        }}/>
        <p><a className="v6-inline" href="#reports">تابع الأثر في الأستاذ والقوائم <ArrowUpLeft aria-hidden="true"/></a></p>
      </div>
    </div>
  </div>;
}

export function ReportCenter({ examples }: { examples: Examples }) {
  const [selected, setSelected] = useState<ReportKey>("income");
  const [method, setMethod] = useState<InventoryMethod>("average");
  const [query, setQuery] = useState("");
  const [, title, link] = reportNav.find(([key]) => key === selected)!;
  return <div className="v6-report-panel">
    <div className="v6-choice-row" role="group" aria-label="اختر التقرير المالي">
      {reportNav.map(([key, name]) => <button type="button" key={key} aria-pressed={key === selected} aria-controls="v6-report-result"
        onClick={() => { setSelected(key); setQuery(""); }}>{name}</button>)}
    </div>
    <div className="v6-report-filters">
      <CostingSwitch method={method} onChange={setMethod} label="طريقة التكلفة في التقارير"/>
      <label><Search aria-hidden="true"/> ابحث داخل التقرير<input type="search" value={query}
        onChange={event => setQuery(event.target.value)} placeholder="اسم الحساب أو المرجع"/></label>
    </div>
    <div id="v6-report-result" aria-live="polite">
      <p className="v6-period"><bdi>يناير 2026</bdi> · شركة مخزون افتراضية · <bdi>EGP</bdi></p>
      <ReportTable label={title} report={examples[method].reports[selected]} query={query}/>
      <a href={link} className="v6-inline">افتح {title} في التجربة <ArrowUpLeft aria-hidden="true"/></a>
    </div>
  </div>;
}
