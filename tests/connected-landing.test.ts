import { describe, expect, it } from "vitest";
import { buildConnectedWorkflow, buildCostingExample } from "../public-trial/app/connected/data";

describe("connected landing accounting examples", () => {
  it("recognizes inventory on the partial receipt and clears it without adding stock again", () => {
    const [order, receipt, draft, posted, transfer, report] = buildConnectedWorkflow();
    expect(order).toMatchObject({ inventory: 480000, units: 80 });
    expect(receipt).toMatchObject({ inventory: 600000, units: 100, check: { unmatched: 1, clearing: 120000 } });
    expect(draft).toMatchObject({ inventory: 600000, units: 100, check: { unmatched: 1, clearing: 120000 } });
    expect(draft.entries.map(line => Math.max(line.credit, line.debit))).toContain(10000);
    expect(posted).toMatchObject({ inventory: 600000, units: 100, check: { unmatched: 0, clearing: 0 } });
    expect(transfer.warehouses.map(warehouse => warehouse.value)).toEqual([540000, 60000]);
    expect(report.inventory).toBe(600000);
    expect([order, receipt, draft, posted, transfer, report].every(frame => frame.check.trial && frame.check.position && frame.check.stock === 0)).toBe(true);
  });

  it("renders the existing average and FIFO scenario into reconciled landing reports", () => {
    expect(buildCostingExample("average")).toMatchObject({ sales: 1200000, cogs: 720000, gross: 480000, value: 480000, units: 80, checks: { trial: true, position: true } });
    expect(buildCostingExample("fifo")).toMatchObject({ sales: 1200000, cogs: 640000, gross: 560000, value: 560000, units: 80, checks: { trial: true, position: true } });
  });
});
