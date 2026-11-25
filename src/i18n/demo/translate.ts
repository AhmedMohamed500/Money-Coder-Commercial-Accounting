import type { LanguageDisplayMode } from "@/domain/demo/types";
import { financialTerminology } from "@/i18n/terminology/registry";
import { createControlRegistry } from "@/application/control-engine/control-registry";
import { arabicCopy, englishCopy, systemLabels } from "./catalog";

const arabic = /[\u0600-\u06ff]/u;
const terminology = new Map([
  ...Object.values(financialTerminology).map(term => [term.ar, term.en] as const),
  ...createControlRegistry().map(rule => [rule.nameAr, rule.nameEn] as const),
]);
function compileTemplates(catalog: Readonly<Record<string, string>>) {
  return Object.entries(catalog).filter(([source]) => source.includes("{0}")).map(([source, translation]) => {
    const pattern = source.split(/(\{\d+\})/u).map(part => /^\{\d+\}$/u.test(part)
      ? "(.+?)"
      : part.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")).join("");
    return { pattern: new RegExp(`^${pattern}$`, "u"), translation };
  });
}

const englishTemplates = compileTemplates(englishCopy);
const arabicTemplates = compileTemplates(arabicCopy);

export function translateDemoText(mode: LanguageDisplayMode, value: string): string;
export function translateDemoText(mode: LanguageDisplayMode, value: string | null | undefined): string | null | undefined;
export function translateDemoText(mode: LanguageDisplayMode, value: string | null | undefined) {
  if (value == null || !value.trim()) return value;
  const source = value.trim();
  const label = Object.hasOwn(systemLabels, source) ? systemLabels[source] : undefined;
  if (label) return value.replace(source, () => mode === "EN" ? label[1] : mode === "AR" ? label[0] : `${label[0]} — ${label[1]}`);
  let result = source;
  if (mode === "AR" || (mode === "EN" && arabic.test(source))) {
    const catalog = mode === "AR" ? arabicCopy : englishCopy;
    const templates = mode === "AR" ? arabicTemplates : englishTemplates;
    result = Object.hasOwn(catalog, source) ? catalog[source] : mode === "EN" ? terminology.get(source) ?? source : source;
    if (result === source) {
      for (const { pattern, translation } of templates) {
        const match = pattern.exec(source);
        if (match) {
          result = translation.replace(/\{(\d+)\}/gu, (_, index: string) => translateDemoText(mode, match[Number(index) + 1]));
          break;
        }
      }
    }
  }
  return value.replace(source, () => result);
}
