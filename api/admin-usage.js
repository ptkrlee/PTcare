import {createClient} from '@supabase/supabase-js';
import {publicProject} from '../src/public-project.js';
import {summarizeMemberUsage} from '../src/admin-usage.js';

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const pageLimit=10;
const concurrentReads=3;

export function createAdminUsageHandler(connect=createClient,env=process.env){
 return async function adminUsage(req,res){
  res.setHeader('Cache-Control','no-store');
  const fail=(status,code)=>res.status(status).json({code});
  if(req.method!=='POST'){
   res.setHeader('Allow','POST');
   return fail(405,'method');
  }
  const bearer=req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if(!bearer)return fail(401,'login');
  let body=req.body;
  if(typeof body==='string'){
   if(body.length>2048)return fail(413,'input');
   try{body=JSON.parse(body);}catch{return fail(400,'input');}
  }
  if(!Array.isArray(body?.userIds)||!body.userIds.length||body.userIds.length>pageLimit||
   body.userIds.some(id=>typeof id!=='string'||!uuid.test(id)))return fail(400,'input');
  const ids=[...new Set(body.userIds.map(id=>id.toLowerCase()))];
  const url=(env.VITE_SUPABASE_URL||publicProject.url).trim();
  const key=(env.VITE_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_ANON_KEY||publicProject.publishableKey).trim();
  const deadline=AbortSignal.timeout(8500);
  try{
   // The caller's session and the existing admin RPC restrictions apply to every read.
   const client=connect(url,key,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{headers:{Authorization:'Bearer '+bearer}},
   });
   const {data:access,error,status}=await client.rpc('my_access').abortSignal(deadline);
   if(status===401)return fail(401,'login');
   if(status===403||(!error&&!access?.is_admin))return fail(403,'forbidden');
   if(error)return fail(deadline.aborted?504:503,'unavailable');
   const summaries={};
   for(let offset=0;offset<ids.length&&!deadline.aborted;offset+=concurrentReads){
    const batch=ids.slice(offset,offset+concurrentReads);
    await Promise.all(batch.map(async id=>{
     try{
      const {data,error:recordError}=await client.rpc('admin_patient_records',{p_owner_id:id}).abortSignal(deadline);
      if(!recordError&&Array.isArray(data)){
       const {assessments,exerciseRecords,lastSavedAt}=summarizeMemberUsage(data);
       summaries[id]={assessments,exerciseRecords,lastSavedAt};
      }
     }catch{
      // A failed read stays unknown instead of being reported as zero.
     }
    }));
   }
   return res.status(200).json({summaries});
  }catch{
   return fail(deadline.aborted?504:503,'unavailable');
  }
 };
}

export default createAdminUsageHandler();
