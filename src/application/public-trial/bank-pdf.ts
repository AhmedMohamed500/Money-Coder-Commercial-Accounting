import { getDocument, PDFWorker, VerbosityLevel } from "pdfjs-dist";
import { assertFinance } from "./v6-math";

const maxBytes=512*1024;
export async function readSyntheticBankPdf(input:Uint8Array) {
  assertFinance(input.length>4&&input.length<=maxBytes&&new TextDecoder().decode(input.slice(0,5))==="%PDF-","V6_BANK_PDF");
  const port=new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs",import.meta.url),{type:"module"});
  const worker=PDFWorker.create({port,verbosity:VerbosityLevel.ERRORS});
  const task=getDocument({data:input.slice(),worker,useWorkerFetch:false,useWasm:false,disableFontFace:true,useSystemFonts:false,
    stopAtErrors:true,maxImageSize:0,verbosity:VerbosityLevel.ERRORS});
  let timer:ReturnType<typeof setTimeout>|undefined;
  const timeout=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error("V6_BANK_PDF_TIMEOUT")),7_000);});
  async function extract() {
    const pdf=await task.promise;
    assertFinance(pdf.numPages>0&&pdf.numPages<=6,"V6_BANK_PDF");
    const all:string[][]=[];
    let signature="";
    for(let number=1;number<=pdf.numPages;number++) {
      const page=await pdf.getPage(number);
      const text=await page.getTextContent();
      let line="";
      for(const item of text.items) {
        if(!("str" in item))continue;
        line+=(line?" ":"")+item.str;
        if(item.hasEOL)line+="\n";
        assertFinance(line.length<=120_000,"V6_BANK_PDF");
      }
      for(const row of line.split("\n").map(value=>value.trim()).filter(Boolean)) {
        if(!row.includes("|"))continue;
        const fields=row.split("|").map(value=>value.trim());
        assertFinance(fields.length>=3&&fields.length<=24&&fields.every(value=>value.length<=240),"V6_BANK_PDF");
        if(/^(date|transaction date|التاريخ)$/i.test(fields[0])) {
          const current=fields.join("|").toLowerCase();
          assertFinance(!signature||signature===current,"V6_BANK_PDF");
          if(!signature){all.push(fields);signature=current;}
        } else {
          assertFinance(signature&&fields.length===all[0].length,"V6_BANK_PDF");
          all.push(fields);
          assertFinance(all.length<=501,"V6_BANK_PDF");
        }
      }
    }
    assertFinance(all.length>1,"V6_BANK_PDF");
    return all;
  }
  try{return await Promise.race([extract(),timeout]);}
  finally {
    clearTimeout(timer);
    void task.destroy().catch(()=>undefined);
    worker.destroy();
    port.terminate();
  }
}

export function syntheticBankPdf(table:string[][]) {
  const content="BT /F1 11 Tf 40 780 Td "+table.map(row=>"("+row.join(" | ").replace(/[\\()]/g,character=>"\\"+character)+") Tj 0 -18 Td").join("\n")+" ET";
  const objects=[
    "<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 850] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length "+content.length+" >>\nstream\n"+content+"\nendstream",
  ];
  let raw="%PDF-1.4\n";
  const offsets=objects.map((item,index)=>{const offset=raw.length;raw+=(index+1)+" 0 obj\n"+item+"\nendobj\n";return offset;});
  const xref=raw.length;
  raw+="xref\n0 "+(objects.length+1)+"\n0000000000 65535 f \n"+offsets.map(offset=>String(offset).padStart(10,"0")+" 00000 n \n").join("")+
    "trailer\n<< /Root 1 0 R /Size "+(objects.length+1)+" >>\nstartxref\n"+xref+"\n%%EOF\n";
  return new TextEncoder().encode(raw);
}
