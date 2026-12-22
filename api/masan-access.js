import {createClient} from '@supabase/supabase-js';
import {publicProject} from '../src/public-project.js';

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const normalize=value=>value?.trim().replace(/\/+$/,'');
// Only the server can write app_metadata. The browser never supplies a role, actor or project.
export function createMasanHandler(connect=createClient,env=process.env){
 return async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  const fail=(status,code)=>res.status(status).json({code});
  const url=normalize(env.VITE_SUPABASE_URL||publicProject.url);
  const key=(env.VITE_SUPABASE_PUBLISHABLE_KEY||env.VITE_SUPABASE_ANON_KEY||publicProject.publishableKey).trim();
  const secret=env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const configured=!!(secret&&secret!==key&&!secret.startsWith('sb_publishable_')&&(!env.SUPABASE_URL||normalize(env.SUPABASE_URL)===url));
  const auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
  const signal=AbortSignal.timeout(8500);
  const request=(url,init)=>fetch(url,{...init,signal});
  const serverRequest=(url,init)=>{
   const headers=new Headers(init?.headers);
   if(secret.startsWith('sb_secret_'))headers.delete('Authorization');
   return request(url,{...init,headers});
  };
  const server=()=>connect(url,secret,{auth,global:{fetch:serverRequest}});
  if(req.method==='GET'){
   // Validate Auth admin access without retrieving a member or exposing a key.
   res.setHeader('Cache-Control','public, s-maxage=60');
   let ready=false;
   if(configured)try{
    const {error}=await server().auth.admin.getUserById('00000000-0000-4000-8000-000000000000');
    ready=!error||error.code==='user_not_found';
   }catch{}
   return res.status(200).json({configured,ready});
  }
  if(req.method!=='POST')return fail(405,'method');
  const token=req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if(!token)return fail(401,'login');
  let body=req.body;
  if(typeof body==='string'){
   if(body.length>4096)return fail(413,'input');
   try{body=JSON.parse(body);}catch{return fail(400,'input');}
  }
  const {userId,action,enabled,expected}=body||{};
  if(typeof userId!=='string'||!uuid.test(userId)||!['read','set'].includes(action)||
   (action==='set'&&(typeof enabled!=='boolean'||typeof expected!=='boolean')))return fail(400,'input');
  if(!configured)return fail(503,'config');
  try{
   const client=connect(url,key,{auth,global:{fetch:request,headers:{Authorization:'Bearer '+token}}});
   const {data:actor,error}=await client.rpc('my_access');
   if(error)return fail(401,'login');
   if(actor?.is_admin!==true)return fail(403,'forbidden');
   const admin=server().auth.admin;
   const {data,error:lookup}=await admin.getUserById(userId);
   if([401,403].includes(lookup?.status))return fail(503,'server-key');
   if(lookup||!data?.user||data.user.deleted_at)return fail(503,'lookup');
   const current=data.user.app_metadata?.ptcare_masan===true;
   if(action==='read')return res.status(200).json({enabled:current});
   if(current!==expected)return fail(409,'changed');
   if(enabled){
    const {data:members,error:accessError}=await client.rpc('admin_therapists');
    const member=members?.find(row=>row.user_id===userId&&!row.deleted_at);
    if(accessError||!member?.approved||member.member_type!=='therapist'||Date.parse(data.user.banned_until)>Date.now())return fail(403,'therapist');
   }
   const result=await admin.updateUserById(userId,{app_metadata:{ptcare_masan:enabled}});
   if(result.error||result.data?.user?.app_metadata?.ptcare_masan!==enabled)return fail(503,'save');
   return res.status(200).json({enabled});
  }catch{return fail(503,'unavailable');}
 };
}
export default createMasanHandler();
