import {spinalResultSections,bindSpinalResultPhotos} from './spinal-result.js';
import {basicSummaryRows,sgdsInterpretation,basicReportContents} from './basic-assessment.js';
import {clinicalResultTable} from './musculoskeletal.js';
import {escape as e,icon} from './icons.js';
import {computedMeasurements,measurementValueValid} from './extra-assessments.js';
import {closureReminder} from './assessment-closure.js';
import {mountMocaDrawing,legacyObservation} from './moca-ui.js';
import {completionDate} from './assessment-workflow.js';
import {timedCriterion,criterionState,modeKey,bbsTimed} from './timed-criteria.js';
import {scoringVersion} from './clinical-scoring.js';
const has=v=>v!==undefined&&v!==null&&v!=='';
export function resultContents(a,f,s,{patient:p,visit:v,key}){
 if(a.basic)return basicReportContents(p,v,f,s);
 const fields=f.fields||{},dates=[...new Set(Object.values(f.answeredAt||{}))];
 const fieldValue=field=>{const raw=fields[field.id],c=criterionState(field.id,fields);let actual=raw==='skipped'?'미평가':!has(raw)?'미입력':!measurementValueValid(field,raw)?'입력 확인 필요: '+raw:Array.isArray(raw)?raw.join(', ')||'회상 단어 없음':raw+(field.unit?' '+field.unit:'');if(c.active){const criterion=timedCriterion(field.id,fields);actual=(c.bandLabel||(fields[modeKey(field.id)]==='passed'?criterion.pass:criterion.fail))+' / 실제 '+actual+(c.valid?'':' · 확인 필요');}return actual;};
 const table=rows=>`<table class="result-table"><thead><tr><th>평가 항목</th><th>응답 / 수행</th><th>점수</th></tr></thead><tbody>${rows.map(({item,option,skipped})=>{const recall=item.id.match(/-recall-(\d)$/),cue=recall?fields[key+'-cue-'+recall[1]]:null;return `<tr><th scope="row">${e(item.title)}</th><td>${e(key==='satisfaction'&&option?'★'.repeat(option.score):cue&&cue!=='skipped'?cue:s.automatic[item.id]?.active?s.automatic[item.id].reason:option?.label||(skipped?'미평가 · 다음에 하기':'미선택'))}</td><td>${option?option.score:'—'}</td></tr>`;}).join('')}</tbody></table>`;
 const spinal=a.code==='SCA';
 let specs=(a.basic?[]:a.musculoskeletal?a.fields.filter(x=>x.id==='rom-mode'||x.id==='tone-rest'):a.fields||[]).filter(field=>!a.reference||!field.id.includes('-cue-')&&(!['-memory-note','-examiner','-recall-time'].some(suffix=>field.id.endsWith(suffix))||has(fields[field.id])));
 if(spinal)specs=[];
 if(a.reference)specs=specs.filter(field=>field.type!=='checks'||has(fields[field.id]));
 const measurements=a.basic?basicSummaryRows(fields):specs.map(field=>({label:field.label,value:fieldValue(field)}));
 for(const item of a.items){const rule=bbsTimed[item.id];if(!rule)continue;for(const side of rule.bilateral?['right','left']:['']){const id=item.id+'-seconds'+(side?'-'+side:'');if(has(fields[id]))measurements.push({label:item.title+(side==='right'?' · 우':side==='left'?' · 좌':''),value:fields[id]==='skipped'?'미평가':fields[id]+' 초'});}}
 if(!spinal)measurements.push(...computedMeasurements(key,fields,{birth:p.identity.birth,date:v.date,visit:v}));
 const drawings=a.reference?['0','1','2']:Object.keys(f.drawings||{});
 return `<article class="result-sheet compact-result one-page-sheet  ${a.reference?'moca-result':''}${spinal?'spinal-result':''}"><header class="result-header"><span class="result-brand">${icon('plus')} PTcare</span><span>통합돌봄서비스 · 방문운동서비스 플랫폼</span></header><div class="result-title"><span class="eyebrow">${e(a.english)}</span><h1>${e(a.title)}</h1><p>${v.sequence}회차 · ${s.complete?'평가 완료 · '+e(completionDate(s.completedAt)):'미완료 · 부분 기록'}${key==='mbi'&&f.mobility==='wheelchair'?' · 의자차 대체':''}</p></div><dl class="result-person"><div><dt>대상자</dt><dd>${e(p.identity.name)}</dd></div><div><dt>평가일</dt><dd>${e(v.date)}</dd></div><div><dt>생년월일</dt><dd>${e(p.identity.birth)}</dd></div></dl>${spinal?spinalResultSections(a,f,p):`<section class="result-score"><div><span>${a.max===null?'측정 기록':s.complete?'평가 총점':s.answered?'미완료 · 부분 점수':'채점 기록 없음'}</span><p>${a.max===null?s.measured+'개 측정 기록':s.answered+' / '+a.items.length+'항목 채점'}${a.code==='MoCA-K'&&s.answered?` · 원점수 ${s.raw} + 교육 보정 ${s.adjustment}${s.educationKnown?' · 30점 상한':' (교육년수 확인 필요)'}`:''}</p></div><div><strong>${a.max===null?s.measured:s.answered?s.total:'—'}</strong><span>${a.max===null?'개':' / '+a.max+'점'}</span></div></section>`}${(a.reference||key==='sppb')&&dates.length>1?'<p class="result-footnote">여러 날짜에 걸친 기록: 표준 시행 총점으로 해석하지 마세요.</p>':''}${a.sgds?`<p class="result-footnote">${e(sgdsInterpretation(s))}</p>`:''}${a.musculoskeletal?clinicalResultTable(a,f):''}${a.items.length?`<div class="result-tables">${a.reference?table(s.selected.slice(0,Math.ceil(s.selected.length/2)))+table(s.selected.slice(Math.ceil(s.selected.length/2))):table(s.selected)}</div>`:''}${measurements.length?`<section class="result-measurements"><h2>측정값 · 시행 기록</h2><dl>${measurements.map(row=>`<div><dt>${e(row.label)}</dt><dd>${e(row.value)}</dd></div>`).join('')}</dl></section>`:''}${drawings.length?`<section class="result-drawings"><h2>그리기 기록 · 치료사 채점</h2><div class="drawing-thumbnails">${drawings.map(id=>`<figure><figcaption>${e(['길 만들기','정육면체','시계'][Number(id)]||'그리기')}</figcaption>${f.drawings?.[id]?.length?`<canvas width="${f.drawingSizes?.[id]?.width||800}" height="${f.drawingSizes?.[id]?.height||350}" data-result-drawing="${id}"></canvas>`:'<div class="no-drawing">화면 그리기 기록 없음</div>'}</figure>`).join('')}</div></section>`:''}${f.note||f.comment?`<section class="result-comment"><h2>${key==='satisfaction'?'건의 및 개선사항':'평가 메모'}</h2><p>${e(f.comment||f.note)}</p></section>`:''}<footer class="result-footer"><span>${e(a.source||a.english)} · 규칙 ${scoringVersion}</span><span>미평가와 0점, 기준 충족 확인과 실제 측정값을 구분합니다. 해석은 담당 전문가가 확인하세요.</span></footer></article>`;
}


export function assessmentPrintSheet(assessment,form,summary,context){
 const html=resultContents(assessment,form,summary,context);
 if(!summary.closed)return html;
 const detail=summary.complete?'필수항목 작성 완료':'미완료 '+closureReminder(assessment,form,summary).length+'개 · 미평가와 부분 점수 유지';
 return html.replace('</header>',`</header><p class="result-closure-note">치료사 종료 · ${e(completionDate(summary.closedAt))} · ${detail}</p>`);
}

export function bindAssessmentPrintSheet(root,assessment,form,modal){
 if(assessment.code==='SCA')bindSpinalResultPhotos(root,modal);
 return [...root.querySelectorAll('[data-result-drawing]')].map(canvas=>{
  const id=canvas.dataset.resultDrawing;
  canvas.style.pointerEvents='none';
  return mountMocaDrawing(canvas,form.drawings?.[id],()=>{},assessment,id,{legacy:legacyObservation(form,id),editable:false}).ready;
 });
}
