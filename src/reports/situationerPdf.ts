import { jsPDF } from 'jspdf';
import { autoTable, type UserOptions } from 'jspdf-autotable';

interface ReportTask {
  id: string;
  code: string; title: string; value: number; progress: number; status: string;
  start: string; end: string; actualStart: string; actualEnd: string;
  pauses: string;
}
export interface SituationerReport {
  project: string; description: string; date: string; currency: string; preparedBy: string;
  preparedByRole?: string;
  period: string; budget: number; planned: number; actual: number; notes: string;
  phases: { code: string; name: string; budget: number; progress: number; tasks: ReportTask[] }[];
  curve: { date: Date; plannedPct: number; actualPct: number | null; projectedPct: number | null }[];
}

const ink = '#172327';
const muted = '#51646a';
const teal = '#006c63';
const mint = '#8ee6cf';
const pale = '#e7f3ef';
const rule = '#d6dfe0';
const percent = (n: number) => n.toFixed(1) + '%';
const amount = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const shortDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function buildSituationerPdf(report: SituationerReport) {
  const pdf = new jsPDF({ orientation: 'portrait', format: 'a4', unit: 'mm' });
  pdf.setProperties({ title: report.project + ' | Project Situationer Report', author: report.preparedBy });
  const left = 17, right = 193, width = right - left;
  const currency = ({ '₱': 'PHP', '€': 'EUR', '¥': 'JPY' } as Record<string,string>)[report.currency] || report.currency;
  const tasks = report.phases.flatMap(p => p.tasks);
  const earned = tasks.reduce((sum, t) => sum + t.value * t.progress / 100, 0);
  const delta = report.actual - report.planned;
  const date = new Date(report.date + 'T00:00:00');
  const label = (s: string, x: number, y: number, size = 9, color = ink, bold = false, align: 'left'|'right' = 'left') => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color);
    pdf.text(s, x, y, { align });
  };
  const lines = (s: string, size: number, w: number, bold = false): string[] => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size);
    return pdf.splitTextToSize(s, w);
  };
  const line = (x: number, y: number, end: number, color = rule, weight = .25) =>
    pdf.setDrawColor(color).setLineWidth(weight).line(x, y, end, y);
  const section = (index: number, title: string, continued = false) => {
    label('0' + index + '    /    ' + ['OVERVIEW','FINANCIALS','DELIVERY','FIELD NOTES'][index-1], left, 33, 8, teal, true);
    label(title, left, 46, 23, ink, true);
    if (continued) label('CONTINUED', right, 33, 8, muted, true, 'right');
  };

  // Opening page: a project headline, a progress panel and a time-scaled plot.
  label('01    /    Project Situationer Report', left, 33, 10, teal, true);
  const title = lines(report.project, 25, width, true);
  const description = lines(report.description, 10, width);
  title.slice(0,2).forEach((s,i) => label(s, left, 46+i*10, 25, ink, true));
  const offset = title.length > 1 ? 10 : 0;
  description.slice(0,3).forEach((s,i) => label(s,left,54+offset+i*4.5,10,muted));
  const panel = 70 + offset;
  pdf.setFillColor(ink).roundedRect(left,panel,width,47,3,3,'F');
  label('ACCOMPLISHED', 25, panel+10, 8, mint, true);
  label(percent(report.actual), 25, panel+29, 36, '#ffffff', true);
  label('PLANNED', 102, panel+10, 8, mint, true);
  label(percent(report.planned), 102, panel+26, 19, '#ffffff', true);
  label('VARIANCE', 146, panel+10, 8, mint, true);
  label((delta>0?'+':'') + delta.toFixed(1)+' pp',146,panel+26,17,'#ffffff',true);
  line(25,panel+38,185,'#405255',1.7);
  line(25,panel+38,25+1.6*report.actual,mint,1.7);
  pdf.setFillColor('#ffffff').circle(25+1.6*report.planned,panel+38,1.35,'F');

  label('Progress over time', left, 140, 15, ink, true);
  const series = [
    ['plannedPct', 'Planned', '#617379', [2,1], 105],
    ['actualPct', 'Actual', teal, [], 137],
    ['projectedPct', 'Forecast', '#a65019', [1,1], 164],
  ] as const;
  const curve = report.curve;
  const first = curve[0], last = curve[curve.length-1];
  const plotX = (d: Date) => 31 + 160*(+d - +first.date)/Math.max(1,+last.date - +first.date);
  const plotY = (n: number) => 210 - n*.57;
  for (let n=0;n<=100;n+=25) {
    line(31,plotY(n),191);
    label(n+'%',28,plotY(n)+1,8,muted,false,'right');
  }
  for (const [key,name,color,dash,x] of series) {
    pdf.setLineDashPattern([...dash],0);
    line(x,139,x+7,color,.75);
    label(name,x+9,140,8,muted);
    // Draw uninterrupted paths so dash spacing is independent of sample density.
    let drawing = false;
    for (const point of curve) {
      const val = point[key];
      if (val == null) {
        if (drawing) pdf.stroke();
        drawing = false;
      } else {
        if (drawing) pdf.lineTo(plotX(point.date),plotY(val));
        else pdf.moveTo(plotX(point.date),plotY(val));
        drawing = true;
      }
    }
    if (drawing) pdf.stroke();
    pdf.setLineDashPattern([],0);
  }
  if (first && last) {
    const x = plotX(date);
    pdf.setDrawColor(teal).setLineWidth(.25).line(x,151,x,210);
    pdf.setFillColor(teal).circle(x,plotY(report.actual),1.5,'F');
    label(shortDate(first.date),31,216,8,muted);
    label(shortDate(last.date),191,216,8,muted,false,'right');
    label('As of '+shortDate(date),Math.min(x,165),149,8,teal,true);
  }
  label('Earlier progress is estimated. The marker shows recorded progress on the report date.',left,226,9,muted);
  line(left,236,right);
  const metrics = [
    ['CONTRACT VALUE',report.budget ? currency+' '+amount(report.budget) : 'Not set'],
    ['DELIVERED',tasks.filter(t=>t.status==='Completed').length+' of '+tasks.length],
    ['OVERDUE',String(tasks.filter(t=>t.status==='Overdue').length)],
  ];
  metrics.forEach(([key,value],i)=>{
    const x = [left,101,159][i];
    label(key,x,246,8,muted,true);
    label(value,x,257,14,ink,true);
  });
  label(report.budget ? 'Progress is weighted by contract value.' : 'No contract value entered. Each deliverable has equal weight.',left,269,9,muted);

  function ledger(index: number, title: string, head: string[], body: string[][], options: UserOptions) {
    autoTable(pdf,{
      theme:'plain', startY:73, margin:{left,right:left,top:54,bottom:23},
      head:[head], body, rowPageBreak:'avoid',
      styles:{font:'helvetica',fontSize:8,cellPadding:2,overflow:'linebreak',textColor:ink,
        valign:'middle',lineColor:rule,lineWidth:{bottom:.2},minCellHeight:10},
      headStyles:{textColor:muted,fontStyle:'bold',fontSize:7.5},
      didDrawPage: data => section(index,title,data.pageNumber>1),
      ...options,
    });
  }

  pdf.addPage();
  label('Earned to date',left,58,9,muted);
  label(currency+' '+amount(earned),left,67,15,teal,true);
  label('Remaining contract value',103,58,9,muted);
  label(currency+' '+amount(Math.max(0,report.budget-earned)),103,67,15,ink,true);
  const values: string[][] = [];
  const phaseRows = new Set<number>();
  const weight = (value: number,count: number) =>
    (100*(report.budget ? value/report.budget : count/Math.max(1,tasks.length))).toFixed(2)+'%';
  for (const phase of report.phases) {
    phaseRows.add(values.length);
    values.push([phase.code,phase.name,amount(phase.budget),weight(phase.budget,phase.tasks.length),
      percent(phase.progress),amount(phase.tasks.reduce((n,t)=>n+t.value*t.progress/100,0))]);
    for (const t of phase.tasks) {
      values.push([t.code,t.title,amount(t.value),weight(t.value,1),percent(t.progress),amount(t.value*t.progress/100)]);
    }
  }
  ledger(2,'Schedule of Values',['WBS','Deliverable','Contract '+currency,'Weight','Progress','Earned '+currency],values,{
    columnStyles:{0:{cellWidth:14},2:{cellWidth:32},3:{cellWidth:18},4:{cellWidth:20},5:{cellWidth:32}},
    foot:[['','Contract total',amount(report.budget),tasks.length?'100.00%':'0.00%',percent(report.actual),amount(earned)]],
    showFoot:'lastPage',footStyles:{fillColor:ink,textColor:'#ffffff',fontStyle:'bold',minCellHeight:13},
    didParseCell: d => {
      if (d.column.index>=2) d.cell.styles.halign='right';
      if (d.section==='body' && phaseRows.has(d.row.index)) {
        Object.assign(d.cell.styles,{fillColor:pale,textColor:teal,fontStyle:'bold'});
      }
    },
  });

  pdf.addPage();
  const held = tasks.filter(t=>t.pauses && t.pauses!=='None').length;
  label(report.phases.length+' phases     /     '+tasks.length+' deliverables     /     '+held+' with recorded pauses',left,61,11,teal,true);
  const schedules = tasks.map(t => [t.start,t.end,t.actualStart,t.actualEnd].map(s=>Date.parse(s)));
  const dates = schedules.flat().filter(Number.isFinite);
  const start = dates.reduce((min,n)=>Math.min(min,n), Infinity);
  const end = dates.reduce((max,n)=>Math.max(max,n), -Infinity);
  const day = 86400000;
  const span = end - start + day;
  label('Start above finish. Grey shows planned dates, teal shows recorded dates. A dot marks a single date.',left,68,9,muted);
  ledger(3,'Work Schedule & Pauses',['Deliverable','Timeline','Planned','Actual','Status','Work pauses'],
    report.phases.flatMap(p=>p.tasks.map(t=>[
      t.code+'   '+p.name+'\n'+t.title,'',t.start+'\n'+t.end,t.actualStart+'\n'+t.actualEnd,t.status,t.pauses,
    ])),{
      columnStyles:{
        0:{cellWidth:38,fontStyle:'bold'},1:{cellWidth:36},2:{cellWidth:23},
        3:{cellWidth:23},4:{cellWidth:22},
      },
      didDrawCell: d => {
        if(d.section!=='body' || d.column.index!==1 || !dates.length) return;
        const values = schedules[d.row.index];
        if (!values) return;
        const x = (n:number) => d.cell.x + 2 + (n-start)/span*(d.cell.width-4);
        for (const i of [0,2]) {
          const a=values[i], b=values[i+1];
          const y=d.cell.y+d.cell.height/2+(i-1)*1.45;
          const color=i===0 ? '#89999f' : teal;
          line(d.cell.x+2,y,d.cell.x+d.cell.width-2,rule,.2);
          if(Number.isFinite(a) && Number.isFinite(b) && b>=a) {
            line(x(a),y,Math.max(x(a)+.45,x(b+day)),color,1.65);
          } else if(Number.isFinite(a) || Number.isFinite(b)) {
            pdf.setFillColor(color).circle(x(Number.isFinite(a)?a:b),y,.8,'F');
          }
        }
      },
      didParseCell:d=>{
        if(d.section!=='body') return;
        if(d.column.index===4) d.cell.styles.textColor=d.cell.raw==='Overdue'?'#a65019':teal;
        if(d.column.index===5 && d.cell.raw==='None') d.cell.styles.textColor=muted;
      },
    });

  // Flow the narrative independently of table pagination. Keep the signature area together.
  let y = 0;
  function notesPage(continuation: boolean) {
    pdf.addPage();
    section(4,'Observations & Sign-off',continuation);
    y=62;
  }
  function paragraph(heading:string,body:string) {
    if(y>252) notesPage(true);
    label(heading,left,y,9,teal,true);
    y+=8;
    for(const s of lines(body,11,164)) {
      if(y>270) notesPage(true);
      label(s,left,y,11);
      y+=6;
    }
    y+=9;
  }
  notesPage(false);
  paragraph('REPORTING PERIOD',report.period);
  paragraph('EXECUTIVE OBSERVATIONS',report.notes || 'No observations recorded.');
  if(title.length>2) paragraph('PROJECT',report.project);
  if(description.length>3) paragraph('PROJECT DESCRIPTION',report.description);
  if(y>208) notesPage(true);
  y=Math.max(y,188);
  line(left,y,right);
  y+=12;
  paragraph('PREPARED BY',[report.preparedBy,report.preparedByRole].filter(Boolean).join('  /  ') || 'Not specified');
  if (y>235) notesPage(true);
  line(left,y+24,117,muted);
  line(135,y+24,right,muted);
  label('Signature',left,y+30,9,muted);
  label('Date',135,y+30,9,muted);

  const pages=pdf.getNumberOfPages();
  for(let i=1;i<=pages;i++) {
    pdf.setPage(i);
    pdf.setFillColor(ink).triangle(17,13,20.8,13,22.7,19,'F');
    pdf.triangle(21.8,13,25.7,13,23.3,17,'F');
    pdf.setFillColor(teal).triangle(24,17.4,29,13,25,19,'F');
    label('WAYPOINT',31,18,11,ink,true);
    label(shortDate(date),right,18,9,muted,false,'right');
    line(left,23,right);
    line(left,279,right);
    line(left,279,left+width*i/pages,teal,.7);
    label(lines(report.project,8,141)[0] || '',left,286,8,muted);
    label(String(i).padStart(2,'0')+'   /   '+String(pages).padStart(2,'0'),right,286,8,teal,true,'right');
  }
  return pdf;
}

export async function downloadSituationerPdf(report: SituationerReport) {
  const pdf = buildSituationerPdf(report);
  const filename = `${report.project.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'Project'}-Situationer-${report.date}.pdf`;
  await pdf.save(filename, { returnPromise: true });
}
