export function renderGripFields(a,f,renderField){
 const render=field=>renderField(field,f.fields[field.id]);
 const settings=a.fields.filter(field=>field.type!=='number').map(render).join('');
 const trials=[1,2,3].flatMap(trial=>['right','left'].map(side=>a.fields.find(field=>field.id===`grip-${side}-${trial}`)));
 return `${settings}<div class="measurement-fields grip-trials">${trials.map(render).join('')}</div>`;
}

export function renderSarcopeniaFields(a,f,renderField){
 const group=ids=>`<div class="measurement-fields">${ids.map(id=>{const field=a.fields.find(x=>x.id===id);return field?renderField(field,f.fields[id]):'';}).join('')}</div>`;
 return `<div class="sarcopenia-fields">${group(['asm-guideline','asm-applicability','asm-sex','asm-method','asm-mass','asm-height','asm-index','asm-report-date','asm-date-review'])}<p class="helper">같은 회차의 악력·SPPB·의자 일어서기·TUG·종아리 검사 결과를 아래 통합 요약에 연결합니다. 각 검사 화면에서 측정 조건을 확인해 주세요. 입력·수정할 때마다 요약이 갱신됩니다.</p><details class="sarcopenia-extra"><summary>BMI 보정 · 표1 DXA 참고</summary>${group(['asm-adjustment','asm-weight','asm-bmi-index'])}</details><details class="sarcopenia-extra"><summary>사례 발견 · 별도 SARC-F 총점</summary><p class="helper">SARC-F는 원래 설문을 별도로 시행한 0–10점 총점입니다. 낮은 점수만으로 근감소증을 배제하지 않습니다.</p>${group(['asm-sarcf','asm-clinical-suspicion'])}</details><details class="sarcopenia-extra"><summary>별도 보행 검사 · 400m 걷기 (선택)</summary>${group(['asm-gait-distance','asm-gait-time','asm-gait-protocol','asm-gait-start','asm-walk400-status','asm-walk400-seconds'])}</details><details class="sarcopenia-extra"><summary>이전 판본의 근육량 단독 참고</summary><p class="helper">통합 평가 기준을 선택하지 않은 경우에만 적용되는 이전 참고값입니다.</p>${group(['asm-reference'])}</details></div>`;
}
