// 做二休二排班核心邏輯（平台無關，瀏覽器與 Node 測試共用）
export const BASELINE = "2026-12-25";
const DAY = 86400000;
export const parseDate = s => { const [y,m,d]=s.split("-").map(Number); return Date.UTC(y,m-1,d); };
export const fmtDate = t => new Date(t).toISOString().slice(0,10);
export const addDays = (s,n) => fmtDate(parseDate(s)+n*DAY);
// offset 0,1 上班；2,3 休假（基準日前亦向前推算）
export function cycleType(date, baseline=BASELINE){
  const diff = Math.round((parseDate(date)-parseDate(baseline))/DAY);
  const offset = ((diff % 4)+4)%4;
  return offset<2 ? "work" : "rest";
}
// override: overtime|leave|swap|undefined → 實際類別
export function dayType(date, override, baseline=BASELINE){
  const c = cycleType(date, baseline);
  if(!override) return c;
  if(override==="overtime") return "overtime";
  if(override==="leave") return "leave";
  if(override==="swap") return c==="work" ? "swap-rest" : "swap-work";
  return c;
}
export const isWorkDay = t => ["work","overtime","swap-work"].includes(t);
// from 之後（不含當天）第一個實際上班日 → {date,type}
export function nextWorkDay(from, overrides={}, baseline=BASELINE){
  // 2n+4 天內至少有 n+2 個循環上班日，n 筆標記無法全部蓋掉
  const limit = 2*Object.keys(overrides).length+4;
  for(let i=1;i<=limit;i++){
    const date=addDays(from,i), type=dayType(date, overrides[date], baseline);
    if(isWorkDay(type)) return {date,type};
  }
  return null;
}
export function monthStats(year, month, overrides={}, baseline=BASELINE){
  const s={work:0,overtime:0,rest:0,leave:0,swap:0};
  const days=new Date(Date.UTC(year,month,0)).getUTCDate();
  for(let d=1;d<=days;d++){
    const date=`${year}-${String(month).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
    const t=dayType(date, overrides[date], baseline);
    if(t==="work"||t==="swap-work")s.work++;
    else if(t==="overtime")s.overtime++;
    else if(t==="rest"||t==="swap-rest")s.rest++;
    else if(t==="leave")s.leave++;
    if(overrides[date]==="swap")s.swap++;
  }
  return s;
}
export function workDaysInRange(start, end, overrides={}, baseline=BASELINE){
  const out=[];
  for(let t=parseDate(start); t<=parseDate(end); t+=DAY){
    const date=fmtDate(t), type=dayType(date, overrides[date], baseline);
    if(isWorkDay(type)) out.push({date,type});
  }
  return out;
}
const esc = s => String(s).replace(/\\/g,"\\\\").replace(/;/g,"\\;").replace(/,/g,"\\,").replace(/\n/g,"\\n");
export function buildIcs(start, end, overrides={}, baseline=BASELINE, now=new Date()){
  const stamp=now.toISOString().replace(/[-:]/g,"").replace(/\.\d+/,"");
  const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//CrossAI//ShiftSchedule//ZH-TW","CALSCALE:GREGORIAN","METHOD:PUBLISH","X-WR-CALNAME:做二休二上班班表"];
  for(const {date,type} of workDaysInRange(start,end,overrides,baseline)){
    lines.push("BEGIN:VEVENT",`UID:shift-${date}-${type}@cross-ai`,`DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${date.replace(/-/g,"")}`,`DTEND;VALUE=DATE:${addDays(date,1).replace(/-/g,"")}`,
      "SUMMARY:上班",`DESCRIPTION:${esc(`做二休二循環，基準起始日 ${baseline}。類型：${type}。`)}`,
      "STATUS:CONFIRMED","TRANSP:OPAQUE","END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n")+"\r\n";
}
