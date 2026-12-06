import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { TrialError } from "./ledger";
import { operationLimits } from "./operation-limits";

const maxBytes = operationLimits.importFileBytes;
const maxRows = operationLimits.importRows;
const maxColumns = 24;
const invalid = (): never => { throw new TrialError("BRIDGE_FILE"); };

export function readCsv(text: string): string[][] {
  if (text.length > maxBytes) invalid();
  const records: string[][] = [];
  let row: string[] = [], cell = "", quoted = false, ended = false;
  const finishCell = () => {
    row.push(cell);
    if (row.length > maxColumns || cell.length > 240) invalid();
    cell = ""; ended = false;
  };
  const finishRow = () => {
    finishCell();
    if (row.some(value => value !== "")) records.push(row);
    if (records.length > maxRows + 1) invalid();
    row = [];
  };
  const value = text.replace(/^\ufeff/, "");
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (value[i + 1] === '"') { cell += '"'; i++; }
      else { quoted = false; ended = true; }
    } else if (char === ",") finishCell();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && value[i + 1] === "\n") i++;
      finishRow();
    } else if (char === '"' && !cell && !ended) quoted = true;
    else if (ended || char === '"') invalid();
    else cell += char;
  }
  if (quoted) invalid();
  if (cell || row.length) finishRow();
  return records;
}

const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const pkg = "http://schemas.openxmlformats.org/package/2006/relationships";
export const csvTemplate = (columns: string[]) => "\ufeff" + columns.map(value => '"' + value.replaceAll('"', '""') + '"').join(",") + "\r\n";

export function spreadsheetTemplate(columns: string[], name: string, data: string[][] = []) {
  const rows = [columns, ...data].map((row, rowIndex) => {
    const number = rowIndex + 1;
    const cells = row.map((cell, index) => '<c r="' + String.fromCharCode(65 + index) + number +
      '" t="inlineStr"><is><t>' + escape(cell) + "</t></is></c>").join("");
    return '<row r="' + number + '">' + cells + "</row>";
  }).join("");
  const files: Record<string, string> = {
    "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    "_rels/.rels": '<Relationships xmlns="' + pkg + '"><Relationship Id="rId1" Type="' + rel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    "xl/workbook.xml": '<workbook xmlns="' + main + '" xmlns:r="' + rel + '"><sheets><sheet name="' + escape(name) + '" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<Relationships xmlns="' + pkg + '"><Relationship Id="rId1" Type="' + rel + '/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/worksheets/sheet1.xml": '<worksheet xmlns="' + main + '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="' +
      columns.length + '" width="24" customWidth="1"/></cols><sheetData>' + rows + "</sheetData></worksheet>",
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([key, value]) => [key, strToU8(value)])));
}

export function readSpreadsheet(bytes: Uint8Array) {
  if (bytes.length > maxBytes) invalid();
  let entries = 0, expanded = 0;
  const seen = new Set<string>();
  const files = unzipSync(bytes, { filter: file => {
    entries++;
    if (entries > 100 || seen.has(file.name) || /externalLinks|vbaProject|embeddings|activeX/i.test(file.name)) invalid();
    seen.add(file.name);
    if (!["xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/worksheets/sheet1.xml", "xl/sharedStrings.xml"].includes(file.name)) return false;
    expanded += file.originalSize;
    if (!Number.isSafeInteger(expanded) || expanded > 3 * maxBytes || file.size > maxBytes) invalid();
    return true;
  } });
  const xml = (path: string) => {
    const raw = files[path] ?? invalid();
    const text = strFromU8(raw);
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) return invalid();
    const parsed = new DOMParser().parseFromString(text, "application/xml");
    if (parsed.getElementsByTagName("parsererror").length) return invalid();
    return parsed;
  };
  const workbook = xml("xl/workbook.xml");
  const sheet = Array.from(workbook.getElementsByTagNameNS(main, "sheet"));
  if (sheet.length !== 1) invalid();
  const key = sheet[0].getAttributeNS(rel, "id");
  const targets = Array.from(xml("xl/_rels/workbook.xml.rels").getElementsByTagNameNS(pkg, "Relationship"));
  if (targets.some(node => node.getAttribute("TargetMode") === "External")) invalid();
  const target = targets.find(node => node.getAttribute("Id") === key)?.getAttribute("Target");
  if (!["worksheets/sheet1.xml", "/xl/worksheets/sheet1.xml"].includes(target ?? "")) invalid();
  const data = xml("xl/worksheets/sheet1.xml");
  const textCells = (node: Element) => Array.from(node.getElementsByTagNameNS(main, "t")).map(value => value.textContent).join("");
  const shared = files["xl/sharedStrings.xml"] ? Array.from(xml("xl/sharedStrings.xml").getElementsByTagNameNS(main, "si")).map(textCells) : [];
  const rawRows = Array.from(data.getElementsByTagNameNS(main, "row"));
  if (rawRows.length > maxRows + 1 || data.getElementsByTagNameNS(main, "f").length) invalid();
  return rawRows.map(row => {
    const fields: string[] = [];
    const used = new Set<number>();
    for (const cell of Array.from(row.getElementsByTagNameNS(main, "c"))) {
      const address = /^([A-X])\d{1,5}$/.exec(cell.getAttribute("r") ?? "") ?? invalid();
      const index = address[1].charCodeAt(0) - 65;
      if (used.has(index)) invalid();
      used.add(index);
      const type = cell.getAttribute("t");
      const value = cell.getElementsByTagNameNS(main, "v")[0]?.textContent ?? "";
      if (!["inlineStr", "s", "n", "str", null].includes(type)) invalid();
      fields[index] = type === "inlineStr" ? textCells(cell) : type === "s" ? shared[Number(value)] ?? invalid() : value;
      if (fields[index].length > 240) invalid();
    }
    return Array.from(fields, value => value ?? "");
  }).filter(row => row.some(Boolean));
}

export async function readBridgeFile(file: File) {
  if (!file.size || file.size > maxBytes || !/\.(xlsx|csv)$/i.test(file.name)) invalid();
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  const fingerprint = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
  const rows = /\.csv$/i.test(file.name) ? readCsv(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) : readSpreadsheet(bytes);
  if (!rows.length || rows[0].some(value => !value.trim()) || new Set(rows[0].map(value => value.trim().toLowerCase())).size !== rows[0].length) invalid();
  return { fingerprint, headers: rows[0], rows: rows.slice(1) };
}
