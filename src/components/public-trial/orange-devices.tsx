import { ArrowUpRight, Bell, ChartNoAxesCombined, ClipboardList, FileText, Layers3, Menu, Search, ShieldCheck, WalletCards } from "lucide-react";
import { Brand } from "./brand";
import { Numbers } from "./metric-grid";

const money=new Intl.NumberFormat("en-EG",{maximumFractionDigits:0});
export type ExampleMonth={label:string;revenue:number;expense:number;profit:number};

function points(values:number[]){
  const max=Math.max(...values,1);
  const y=(value:number)=>85-value/max*72;
  const curve:string[]=[];
  for(let i=0;i<values.length-1;i++){
    for(let step=0;step<8;step++){
      const weight=step/8, ease=weight*weight*(3-2*weight);
      curve.push(((i+weight)/(values.length-1)*100).toFixed(2)+"% "+(y(values[i])+(y(values[i+1])-y(values[i]))*ease).toFixed(2)+"%");
    }
  }
  curve.push("100% "+y(values.at(-1)!).toFixed(2)+"%");
  return curve;
}

export function DevicePreview({metrics,monthly}:{metrics:readonly(readonly[string,number])[];monthly:ExampleMonth[]}){
  const sales=metrics[0][1],costs=metrics[1][1],profit=metrics[2][1];
  const margin=sales?(profit/sales*100).toFixed(1):"0.0";
  const chart=points(monthly.map(item=>item.profit));
  const base=chart.map(point=>{
    const [x,y]=point.split(" ");
    return x+" "+(parseFloat(y)+1.15).toFixed(2)+"%";
  }).reverse();
  const latest=monthly.at(-1)!;
  const mobileValues=[["إيرادات يونيو",latest.revenue],["مصروفات يونيو",latest.expense],["صافي الربح",latest.profit]] as const;
  const high=Math.max(...monthly.map(item=>item.profit),1);
  return <figure className="v3-devices" aria-label="معاينة لوحة Money Coder على الكمبيوتر والموبايل بأرقام افتراضية بالجنيه المصري">
    <div className="v3-laptop" aria-hidden="true">
      <div className="v3-laptop-lid">
        <div className="v3-laptop-lens"/>
        <div className="v3-laptop-screen">
          <aside className="v3-device-sidebar"><Brand subtitle=""/>
            <div className="v3-device-selected"><ChartNoAxesCombined/> الرئيسية</div>
            <div><WalletCards/> العمليات</div><div><ClipboardList/> القيود</div><div><Layers3/> الحسابات</div><div><FileText/> التقارير</div><div><ShieldCheck/> Guardian</div>
          </aside>
          <div className="v3-device-content">
            <div className="v3-device-bar"><Menu/><span>شركة النور التجريبية</span><Search/><Bell/></div>
            <h2>مرحبًا في Money Coder</h2>
            <Numbers metrics={[["إجمالي الإيرادات",sales],["إجمالي المصروفات",costs],["صافي الربح",profit]]} format={value=>money.format(value/100)}/>
            <div className="v3-device-analytics">
              <div className="v3-device-chart"><h3>الأداء المالي</h3>
                <div className="v3-device-plot"><span className="v3-area" style={{clipPath:"polygon("+chart.join(",")+",100% 100%,0% 100%)"}}/>
                  <span className="v3-curve" style={{clipPath:"polygon("+[...chart,...base].join(",")+")"}}/></div>
                <div className="v3-device-months">{monthly.map(item=><span key={item.label}>{item.label}</span>)}</div>
              </div>
              <div className="v3-device-margin"><h3>هامش الربح</h3><div style={{background:"conic-gradient(#f97316 "+margin+"%,#f7dccb 0)"}}>
                <span dir="ltr">{margin}%</span></div><small>بيانات افتراضية · EGP</small></div>
            </div>
          </div>
        </div>
      </div>
      <div className="v3-laptop-keyboard"/><div className="v3-laptop-rim"/>
    </div>
    <div className="v3-phone" aria-hidden="true">
      <div className="v3-phone-camera"/>
      <div className="v3-phone-screen"><Brand subtitle=""/><h3>ملخّص الفترة</h3>
        {mobileValues.map(([label,amount],index)=><div className="v3-phone-money" key={label}><span>{label}<strong dir="ltr">{money.format(amount/100)} <small>EGP</small></strong></span><ArrowUpRight data-tone={index}/></div>)}
        <div className="v3-phone-chart">{monthly.map(item=><span key={item.label} style={{height:item.profit/high*100+"%"}}/>)}</div>
      </div>
    </div>
    <figcaption className="v3-visually-hidden">{metrics.slice(0,3).map(([label,amount])=>label+" "+money.format(amount/100)+" جنيه مصري").join("، ")}</figcaption>
  </figure>;
}
