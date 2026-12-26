import assert from "node:assert";
import {cycleType,dayType,monthStats,workDaysInRange,buildIcs,nextWorkDay,BASELINE} from "./schedule.js";
let n=0; const eq=(a,b,m)=>{assert.deepStrictEqual(a,b,m);n++;};
// 基準日 2026-12-25 起：上上休休
eq([0,1,2,3,4].map(i=>cycleType(`2026-12-${25+i}`)),["work","work","rest","rest","work"],"cycle");
eq(cycleType("2026-12-24"),"rest","before baseline"); // 前一天為休假第2天
eq(cycleType("2026-12-23"),"rest","before2"); eq(cycleType("2026-12-22"),"work","before3");
// 單日標記
eq(dayType("2026-12-27","overtime"),"overtime"); eq(dayType("2026-12-25","leave"),"leave");
eq(dayType("2026-12-25","swap"),"swap-rest"); eq(dayType("2026-12-27","swap"),"swap-work");
eq(dayType("2026-12-28"),"rest","override不影響後續");
// 2027-01 統計（基準2026-12-25推算：上班16休假15）
eq(monthStats(2027,1),{work:16,overtime:0,rest:15,leave:0,swap:0},"jan stats");
eq(monthStats(2027,1,{"2027-01-01":"overtime"}).overtime,1);
// 匯出只含上班類
const wd=workDaysInRange("2026-12-25","2026-12-31",{"2026-12-27":"overtime","2026-12-29":"leave"});
eq(wd.map(x=>x.date),["2026-12-25","2026-12-26","2026-12-27","2026-12-30"],"export days");
const ics=buildIcs("2026-12-25","2026-12-31",{},"2026-12-25",new Date("2026-12-26T00:00:00Z"));
assert(ics.includes("\r\n")&&ics.includes("SUMMARY:上班")&&!ics.includes("VALARM"));n++;
eq((ics.match(/BEGIN:VEVENT/g)||[]).length,4,"ics events 25,26,29,30");
assert(ics.includes("DTSTART;VALUE=DATE:20261225")&&ics.includes("DTEND;VALUE=DATE:20261226"));n++;
// 下一個上班日（不含當天）
eq(nextWorkDay("2026-12-25"),{date:"2026-12-26",type:"work"},"next: tomorrow");
eq(nextWorkDay("2026-12-26"),{date:"2026-12-29",type:"work"},"next: skip rest");
eq(nextWorkDay("2026-12-28").date,"2026-12-29","next: from rest day");
eq(nextWorkDay("2026-12-30").date,"2027-01-02","next: cross year");
eq(nextWorkDay("2026-12-26",{"2026-12-27":"overtime"}),{date:"2026-12-27",type:"overtime"},"next: overtime");
eq(nextWorkDay("2026-12-26",{"2026-12-28":"swap"}),{date:"2026-12-28",type:"swap-work"},"next: swap work");
eq(nextWorkDay("2026-12-26",{"2026-12-29":"leave"}).date,"2026-12-30","next: skip leave");
eq(nextWorkDay("2026-12-26",{"2026-12-29":"swap"}).date,"2026-12-30","next: skip swap rest");
eq(nextWorkDay("2026-12-26",{"2026-12-29":"leave","2026-12-30":"leave","2027-01-02":"leave","2027-01-03":"leave"}).date,"2027-01-06","next: many leaves");
eq(nextWorkDay("2026-12-26",{},"2026-12-27").date,"2026-12-27","next: custom baseline");
console.log(`PASS ${n} assertions, baseline=${BASELINE}`);
