import { decimal } from "@/application/public-trial/ledger";

export function Numbers({metrics,format=decimal}: {metrics: readonly (readonly [string,number])[];format?:(amount:number)=>string}) {
  return <div className="trial-metrics">{metrics.map(([name,amount])=><div key={name}><span>{name}</span><strong dir="ltr">{format(amount)}</strong></div>)}</div>;
}
