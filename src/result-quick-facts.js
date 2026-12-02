import {escape as e} from './icons.js';

export function resultQuickFacts(facts){
 const entered=facts.filter(([,value])=>value!=null&&value!=='');
 if(!entered.length)return '';
 return `<dl class="result-quick-facts" aria-label="주요 결과">${entered.map(([label,value])=>
  `<div><dt>${e(label)}</dt><dd>${e(value)}</dd></div>`).join('')}</dl>`;
}
