import Link from "next/link";
import { ArrowLeft, ArrowRight, FileSearch } from "lucide-react";
import { useDemo } from "@/demo/state/demo-provider";
import { suggestedAccountMappings } from "@/integrations/demo/synthetic-financial-sources";
import { clientTour, tourFragment, type TourStep } from "./demo-entrypoints";
import "./client-demo-journey.css";

export function ClientDemoJourney({ step }: { step: TourStep }) {
  const { state, service, operation, execute } = useDemo();
  const mode = state.displayMode;
  const copy = ([ar, en]: readonly [string, string]) => mode === "EN" ? en : mode === "BILINGUAL" ? <>{ar} <span lang="en" dir="ltr">— {en}</span></> : ar;
  const index = clientTour.findIndex(item => item.id === step.id);
  const previous = clientTour[index - 1];
  const next = clientTour[index + 1];
  const Forward = mode === "EN" ? ArrowRight : ArrowLeft;
  const Back = mode === "EN" ? ArrowLeft : ArrowRight;
  const organizationId = state.currentOrganizationId;
  const hasFindings = state.findings.some(finding => finding.organizationId === organizationId);

  function openSample() {
    // Keep the sample within this action so Retry resumes a partially prepared batch.
    let batchId: string | undefined;
    void execute("controls", async () => {
      if (service.snapshot().currentOrganizationId !== organizationId) return;
      batchId ??= await service.loadSyntheticImport("EXCEL");
      let batch = service.snapshot().importBatches.find(item => item.id === batchId);
      if (batch?.status === "ROLLED_BACK") {
        batchId = await service.loadSyntheticImport("EXCEL");
        batch = service.snapshot().importBatches.find(item => item.id === batchId);
      }
      if (batch?.status === "LOADED") await service.applyImportMappings(batchId, suggestedAccountMappings(organizationId));
      if (batch?.status === "LOADED" || batch?.status === "MAPPED") await service.validateImportBatch(batchId);
      const snapshot = batch?.status === "CONFIRMED"
        ? service.snapshot().financialSnapshots.find(item => item.batchId === batchId)?.id
        : await service.confirmImportBatch(batchId);
      if (snapshot) await service.runControlSnapshot(snapshot);
    });
  }

  return <section className="client-journey" id="client-journey" aria-labelledby="client-journey-title" data-step={step.id}>
    <div className="client-journey-meta">
      <span>{copy(["جولة في خمس دقائق", "5-minute tour"])}</span>
      <span>{copy(["عرض · بيانات افتراضية", "DEMO · SYNTHETIC DATA"])}</span>
    </div>
    <ol className="client-journey-progress" aria-label={mode === "EN" ? "Tour steps" : "مراحل الجولة"}>
      {clientTour.map((item, position) => <li key={item.id} aria-current={item.id === step.id ? "step" : undefined} data-complete={position < index}>
        <span>{position + 1}</span>{copy(item.title)}
      </li>)}
    </ol>
    <div className="client-journey-content" key={step.id}>
      <h2 id="client-journey-title" tabIndex={-1}>{copy(step.title)}</h2>
      <p>{mode === "EN" ? step.detail[1] : step.detail[0]}</p>
      {mode === "BILINGUAL" && <p lang="en" dir="ltr">{step.detail[1]}</p>}
      {step.id === "guardian" && !hasFindings && <button className="client-journey-sample" type="button" disabled={operation.status === "loading"} onClick={openSample}>
        <FileSearch aria-hidden="true" />{copy(["افتح دليلًا افتراضيًا", "Open sample evidence"])}
      </button>}
    </div>
    <nav className="client-journey-actions" aria-label={mode === "EN" ? "Tour navigation" : "التنقل في الجولة"}>
      {previous ? <a data-tour-back href={tourFragment(previous.id)}><Back aria-hidden="true" />{copy(["السابق", "Back"])}</a>
        : <Link data-tour-back href="/" prefetch={false}><Back aria-hidden="true" />{copy(["العودة للموقع", "Back to website"])}</Link>}
      {next ? <a data-tour-next href={tourFragment(next.id)}>{copy(["التالي", "Next"])} · {copy(next.title)}<Forward aria-hidden="true" /></a>
        : <Link data-tour-next href="/#reports" prefetch={false}>{copy(["العودة إلى معرض التقارير", "Back to the showcase"])}<Forward aria-hidden="true" /></Link>}
    </nav>
  </section>;
}
