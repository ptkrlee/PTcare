import {recordedAssessmentKeys} from './assessment-history.js';

export function summarizeMemberUsage(rows){
 const byAssessment={};
 let visits=0, assessments=0, assessmentVisits=0, exerciseRecords=0, lastSaved=0;
 for(const row of rows){
  lastSaved=Math.max(lastSaved,Date.parse(row.updated_at)||0);
  for(const visit of row.document?.visits||[]){
   visits++;
   const keys=recordedAssessmentKeys(visit);
   assessments+=keys.length;
   if(keys.length)assessmentVisits++;
   for(const key of keys)byAssessment[key]=(byAssessment[key]||0)+1;
   // The exercise print picker also considers a saved chart the record for its visit.
   if(visit.chart)exerciseRecords++;
  }
 }
 return {patients:rows.length,visits,assessments,assessmentVisits,exerciseRecords,
  lastSavedAt:lastSaved?new Date(lastSaved).toISOString():null,byAssessment};
}
