"use client";

import { ArrowUpLeft, BookOpen, Boxes, ChartNoAxesCombined, Check, CheckCircle2, ClipboardCheck, Coins, FileText, LayoutDashboard,
  ListChecks, PackageCheck, PanelTop, PlayCircle, Scale, ShieldCheck, ShoppingCart, Warehouse } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Brand } from "@/components/public-trial/brand";
import type { AmountRow, ConnectedWorkflow } from "./data";

export const amount = (minor: number) => (minor / 100).toLocaleString("en-EG", { maximumFractionDigits: 2 });
const stageCards = [
  [ShoppingCart, "أمر شراء", "الطلب والاعتماد"],
  [PackageCheck, "استلام البضاعة", "إثبات الكميات المستلمة"],
  [FileText, "مطابقة الفاتورة", "الأمر والاستلام والفاتورة"],
  [BookOpen, "القيد المحاسبي", "المراجعة والترحيل"],
  [Boxes, "حركة المخزون", "الكميات وتوزيع التكلفة"],
  [ChartNoAxesCombined, "التقارير المالية", "الأستاذ والميزان والمركز المالي"],
] as const;

export function LaptopFrame({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={"v6-laptop " + className}>
    <div className="v6-laptop-frame"><span className="v6-camera" aria-hidden="true"/><div className="v6-laptop-screen">{children}</div></div>
    <div className="v6-laptop-base" aria-hidden="true"><span/></div>
  </div>;
}

export function Money({ value, suffix }: { value: number; suffix?: boolean }) {
  const absolute = amount(Math.abs(value));
  return <bdi dir="ltr" className={value < 0 ? "v6-negative" : undefined}>
    {value < 0 ? "(" + absolute + ")" : absolute}{suffix && <small> EGP</small>}
  </bdi>;
}

function MetricRows({ rows }: { rows: readonly AmountRow[] }) {
  return <dl className="v6-metric-rows">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd><Money value={value}/></dd></div>)}</dl>;
}

function BalanceStatus({ valid, balanced, unbalanced }: { valid: boolean; balanced: string; unbalanced: string }) {
  return <span className={valid ? "v6-check" : "v6-check v6-check-alert"}>
    {valid ? <CheckCircle2 aria-hidden="true"/> : <ClipboardCheck aria-hidden="true"/>}{valid ? balanced : unbalanced}
  </span>;
}

function Connections() {
  return <svg className="v6-connections" viewBox="0 0 1200 460" preserveAspectRatio="none" aria-hidden="true">
    <g fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M245 127 C289 127 275 187 323 187 M245 330 C293 330 278 275 323 275"/>
      <path d="M956 127 C911 127 924 188 877 188 M956 330 C911 330 922 275 877 275"/>
    </g>
    {[245, 956].flatMap(x => [127, 330].map(y => <circle key={x + ":" + y} cx={x} cy={y} r="5" fill="currentColor"/>))}
  </svg>;
}

function FinancePanels({ frame, side }: { frame: ConnectedWorkflow[number]; side: "left" | "right" }) {
  if (side === "left") return <div className="v6-rail v6-rail-left" dir="rtl">
    <article className="v6-rail-card"><h3><ListChecks aria-hidden="true"/>الأستاذ العام</h3><MetricRows rows={frame.ledger}/></article>
    <article className="v6-rail-card">
      <h3><Scale aria-hidden="true"/>ميزان المراجعة</h3>
      <div className="v6-totals"><div><small>ختامي مدين</small><strong><Money value={frame.check.debit}/></strong></div>
        <div><small>ختامي دائن</small><strong><Money value={frame.check.credit}/></strong></div></div>
      <BalanceStatus valid={frame.check.trial} balanced="متوازن" unbalanced="يحتاج مراجعة"/>
    </article>
  </div>;
  return <div className="v6-rail v6-rail-right" dir="rtl">
    <article className="v6-rail-card"><h3><Coins aria-hidden="true"/>المركز المالي</h3><MetricRows rows={frame.position}/></article>
    <article className="v6-rail-card">
      <h3><ShieldCheck aria-hidden="true"/>رقابة Guardian</h3>
      <BalanceStatus valid={frame.check.trial} balanced="توازن القيود" unbalanced="فرق في القيود"/>
      <BalanceStatus valid={!frame.check.stock} balanced="مطابقة المخزون والأستاذ" unbalanced="فرق مع الأستاذ"/>
      <dl className="v6-guardian-numbers"><div><dt>استلام غير مفوتر</dt><dd>{frame.check.unmatched}</dd></div>
        <div><dt>رصيد المقاصة</dt><dd><Money value={frame.check.clearing}/></dd></div></dl>
    </article>
  </div>;
}

function ActivityChart({ frame }: { frame: ConnectedWorkflow[number] }) {
  const range = Math.max(1, ...frame.series.flatMap(row => [row.sales, row.purchases]));
  const line = (column: "sales" | "purchases") => frame.series.map((row, i) => (8 + i * 50) + "," + (92 - row[column] / range * 76)).join(" ");
  return <div className="v6-chart">
    <strong>حركة المبيعات والمشتريات</strong>
    <div className="v6-chart-key"><span>المبيعات</span><span>المشتريات</span></div>
    <svg viewBox="0 0 266 100" aria-hidden="true" preserveAspectRatio="none">
      <path d="M8 16H258 M8 41H258 M8 66H258 M8 92H258" stroke="#e7e9ed" strokeWidth="1"/>
      <polyline points={line("sales")} className="v6-sales-line" fill="none" strokeWidth="3" strokeLinejoin="round"/>
      <polyline points={line("purchases")} className="v6-purchase-line" fill="none" strokeWidth="3" strokeLinejoin="round"/>
    </svg>
    <div className="v6-axis" dir="ltr">{frame.series.map(row => <span key={row.day}>{row.day}</span>)}</div>
  </div>;
}

function WarehouseChart({ frame }: { frame: ConnectedWorkflow[number] }) {
  let start = 0;
  const colors = ["#ef7100", "#33465c", "#ffd7ae"];
  const segments = frame.warehouses.map((row, index) => {
    const end = start + row.value / (frame.inventory || 1) * 100;
    const part = colors[index % colors.length] + " " + start + "% " + end + "%";
    start = end;
    return part;
  });
  return <div className="v6-chart v6-warehouse-chart"><strong>توزيع قيمة المخزون</strong>
    <div><div className="v6-donut" style={{ background: frame.inventory ? "conic-gradient(" + segments.join(",") + ")" : "#e9edf1" }}>
      <span><Money value={frame.inventory}/><small>ج.م.</small></span>
    </div>
    <ul>{frame.warehouses.map((row, index) => <li key={row.name}><i style={{ background: colors[index % colors.length] }} aria-hidden="true"/>
      <span>{row.name}<bdi><Money value={row.value}/></bdi></span></li>)}</ul></div>
  </div>;
}

function DashboardPreview({ frame, stage }: { frame: ConnectedWorkflow[number]; stage: number }) {
  const nav = [[LayoutDashboard, "الرئيسية"], [ShoppingCart, "المشتريات"], [FileText, "المبيعات"], [Warehouse, "المخزون"], [BookOpen, "المحاسبة"], [ChartNoAxesCombined, "التقارير"]] as const;
  const current = [1, 3, 1, 4, 3, 5][stage];
  return <div className="v6-dash" dir="rtl">
    <div className="v6-dash-bar"><Brand subtitle="V5.2+ · المحاسبة التجارية"/><span><PanelTop aria-hidden="true"/> بيانات افتراضية</span></div>
    <div className="v6-dash-grid">
      <aside aria-label="معاينة قائمة التطبيق">{nav.map(([Icon, label], index) => <div className={index === current ? "v6-dash-active" : undefined} key={label}><Icon aria-hidden="true"/>{label}</div>)}</aside>
      <div className="v6-dash-content">
        <div className="v6-dash-heading"><strong>{frame.label}</strong><bdi>{frame.reference}</bdi></div>
        <div className="v6-dash-metrics">
          {([[ShoppingCart, "المشتريات المفوترة", frame.purchases], [FileText, "المبيعات", frame.sales],
            [Boxes, "قيمة المخزون", frame.inventory], [ChartNoAxesCombined, "مجمل الربح", frame.gross]] as const).map(([Icon, label, value]) =>
            <div key={label}><Icon aria-hidden="true"/><span>{label}</span><strong><Money value={value}/></strong><small>ج.م.</small></div>)}
        </div>
        <div className="v6-dash-visuals"><ActivityChart frame={frame}/><WarehouseChart frame={frame}/></div>
      </div>
    </div>
  </div>;
}

export function ConnectedHero({ frames }: { frames: ConnectedWorkflow }) {
  const [stage, setStage] = useState(5);
  const frame = frames[stage];
  return <section className="v6-hero" id="about" aria-labelledby="v6-title">
    <div className="v6-hero-photo" aria-hidden="true"/>
    <svg className="v6-curves" viewBox="0 0 1440 720" preserveAspectRatio="none" aria-hidden="true">
      <path d="M-100 530 C175 310 403 390 657 406 C1016 428 1208 270 1504 32" fill="none" stroke="#ffe2bd" strokeWidth="96"/>
      <path d="M-60 540 C201 328 436 405 645 420 C995 446 1238 263 1490 90" fill="none" stroke="#ffffff" strokeWidth="36"/>
      <path d="M-62 519 C201 309 420 394 647 406 C986 453 1247 255 1498 55" fill="none" stroke="#ffc37c" strokeWidth="1.5"/>
    </svg>
    <div className="v6-wrap v6-hero-inner">
      <div className="v6-hero-copy">
        <div className="v6-release"><span>الإصدار الأحدث</span><bdi>V5.2+</bdi></div>
        <h1 id="v6-title"><span>من العملية التجارية إلى التقارير المالية</span><em>في نظام محاسبي متكامل</em></h1>
        <p>منصة محاسبية تجارية تجمع بين المشتريات والمبيعات والمخزون والتكاليف والقيود والتقارير المالية، في تجربة واحدة مترابطة وسهلة الاستخدام.</p>
        <div className="v6-actions"><a className="v6-btn v6-primary" href="/trial#trade">جرّب النظام الآن مجانًا <ArrowUpLeft aria-hidden="true"/></a>
          <a className="v6-btn v6-secondary" href="#tour"><PlayCircle aria-hidden="true"/>شاهد جولة سريعة</a></div>
        <ul className="v6-promises">{["بدون تسجيل دخول", "بيانات تجريبية افتراضية", "تجربة الوحدات المتاحة"].map(text =>
          <li key={text}><Check aria-hidden="true"/>{text}</li>)}</ul>
      </div>
      <ol className="v6-workflow" aria-label="مراحل العملية التجارية" id="workflow">{stageCards.map(([Icon, title, summary], index) =>
        <li key={title}><button type="button" dir="rtl" aria-pressed={index === stage} onClick={() => setStage(index)} aria-controls="v6-stage">
          <Icon aria-hidden="true"/><strong>{title}</strong><small>{summary}</small>
        </button></li>)}</ol>
      <div id="v6-stage">
        <div className="v6-ecosystem" data-active-stage={stage}>
          <Connections key={stage}/><FinancePanels side="left" frame={frame}/>
          <LaptopFrame><DashboardPreview frame={frame} stage={stage}/></LaptopFrame>
          <FinancePanels side="right" frame={frame}/>
        </div>
        <div className="v6-stage-note" aria-live="polite">
          <div><span className="v6-kicker">الأثر المحاسبي</span><h2>{frame.label}</h2><p>{frame.description}</p></div>
          {frame.entries.length > 0 && <div className="v6-entry-table" tabIndex={0}><table>
            <caption>{stage === 2 ? "قيد مقترح" : "سطور القيد"} · <bdi>{frame.reference}</bdi></caption>
            <thead><tr><th scope="col">الحساب</th><th scope="col">مدين</th><th scope="col">دائن</th></tr></thead>
            <tbody>{frame.entries.map((entry, index) => <tr key={entry.name + index}><th scope="row">{entry.name}</th>
              <td><Money value={entry.debit}/></td><td><Money value={entry.credit}/></td></tr>)}</tbody>
          </table></div>}
        </div>
      </div>
    </div>
  </section>;
}
