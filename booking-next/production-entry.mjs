// Source entry for privately deployed Gen2 functions. Do not copy test secrets.
// Cloud Run IAM intentionally keeps preflight/reconcile/mail private. Guest
// payment creation remains disabled until the separate explicit launch flag.
import {initializeApp,getApps} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getAppCheck} from 'firebase-admin/app-check';
import {readFile} from 'node:fs/promises';
import {connectScopedFirebase} from './scoped-firebase-client.mjs';
import {makeProductionPaymentRuntime,makeProductionMailRuntime} from './release-runtime.mjs';
import {httpAdapter} from './release-router.mjs';
import {makePrivateEndpoint,gatePublicBooking} from './production-gates.mjs';
const project='lake-house-dalarna-cleaning';
const e=process.env;
function common(role){
 if(e.BOOKING_PRODUCTION_PROJECT!==project||![e.GCLOUD_PROJECT,e.GOOGLE_CLOUD_PROJECT].filter(Boolean).every(p=>p===project)||e.BOOKING_RUNTIME_ROLE!==role||e.BOOKING_RELEASE_CONFIGURED!=='true')throw Error('Explicit production runtime configuration required');
 const web=JSON.parse(e.BOOKING_FIREBASE_WEB_CONFIG||'null');
 if(web?.projectId!==project)throw Error('Wrong Firebase project');
 return {web,config:{projectId:project,releaseEnabled:true,backendUid:e.BOOKING_BACKEND_UID,mailerUid:e.BOOKING_MAILER_UID,ownerUid:e.BOOKING_OWNER_UID}};
}
let paymentPromise,mailPromise;
async function setupPayment(){
 if(!paymentPromise)paymentPromise=(async()=>{
  const {web,config}=common('payment');
  if(e.BOOKING_RESEND_KEY||e.BOOKING_MAILER_CREDENTIAL)throw Error('Mail credentials forbidden');
  const complete={...config,termsVersion:e.BOOKING_TERMS_VERSION,termsApproved:e.BOOKING_TERMS_APPROVED==='true',appId:web.appId,webApiKey:web.apiKey,stripeKey:e.BOOKING_STRIPE_KEY,stripeAccount:e.BOOKING_STRIPE_ACCOUNT,webhookSecret:e.BOOKING_WEBHOOK_SECRET,successUrl:e.BOOKING_SUCCESS_URL,cancelUrl:e.BOOKING_CANCEL_URL,priceHashes:JSON.parse(e.BOOKING_PRICE_HASHES||'null')};
  const client=await connectScopedFirebase({webConfig:web,credential:JSON.parse(e.BOOKING_BACKEND_CREDENTIAL||'null'),expectedUid:config.backendUid,claim:'booking_backend',appName:'booking-production-payment'});
  try{
   const admin=getApps().find(a=>a.name==='booking-prod-token-validation')||initializeApp({projectId:project},'booking-prod-token-validation');
   const pricing=JSON.parse(await readFile(new URL('./pricing-snapshot.json',import.meta.url)));
   return makeProductionPaymentRuntime({config:complete,client,adminAuth:getAuth(admin),appCheck:getAppCheck(admin),pricing});
  }catch(err){await client.dispose();throw err;}
 })().catch(err=>{paymentPromise=undefined;throw err;});
 return paymentPromise;
}
async function setupMail(){
 if(!mailPromise)mailPromise=(async()=>{
  const {web,config}=common('mail');
  if(e.BOOKING_STRIPE_KEY||e.BOOKING_WEBHOOK_SECRET||e.BOOKING_BACKEND_CREDENTIAL)throw Error('Payment credentials forbidden');
  const client=await connectScopedFirebase({webConfig:web,credential:JSON.parse(e.BOOKING_MAILER_CREDENTIAL||'null'),expectedUid:config.mailerUid,claim:'booking_mailer',appName:'booking-production-mail'});
  try{return makeProductionMailRuntime({config:{...config,resendKey:e.BOOKING_RESEND_KEY,ownerInbox:e.BOOKING_OWNER_INBOX,replyTo:e.BOOKING_REPLY_TO},client});}catch(err){await client.dispose();throw err;}
 })().catch(err=>{mailPromise=undefined;throw err;});
 return mailPromise;
}
const send=(res,out)=>{res.set('Cache-Control','no-store');res.set('X-Content-Type-Options','nosniff');return res.status(out.status).json(out.body);};
export async function bookingProductionApi(req,res){
 try{
  const runtime=await setupPayment();
  return httpAdapter(gatePublicBooking(runtime.router,{guestEnabled:e.BOOKING_GUEST_ENABLED==='true',ownerEnabled:e.BOOKING_OWNER_ENABLED==='true',quoteEnabled:e.BOOKING_QUOTE_ENABLED==='true',ownerReadEnabled:e.BOOKING_OWNER_READ_ENABLED==='true'}))(req,res);
 }catch{return send(res,{status:503,body:{error:'Booking service unavailable'}});}
}
export async function bookingProductionPreflight(req,res){
 const endpoint=makePrivateEndpoint({path:'/preflight',run:async()=>{
  const r=e.BOOKING_RUNTIME_ROLE==='mail'?await setupMail():await setupPayment();
  await r.verify();return {status:200,body:{verified:true}};
 }});
 return send(res,await endpoint(req));
}
export async function bookingProductionReconcile(req,res){
 const endpoint=makePrivateEndpoint({path:'/reconcile',run:async()=>{
  if(e.BOOKING_WORKERS_ENABLED!=='true')return {status:503,body:{error:'Worker disabled'}};
  return (await setupPayment()).reconcile({method:'POST',path:'/reconcile',raw:Buffer.from('{}')});
 }});return send(res,await endpoint(req));
}
export async function bookingProductionMail(req,res){
 const endpoint=makePrivateEndpoint({path:'/mail',run:async()=>{
  if(e.BOOKING_WORKERS_ENABLED!=='true')return {status:503,body:{error:'Worker disabled'}};
  return (await setupMail()).worker({method:'POST',path:'/mail',raw:Buffer.from('{}')});
 }});return send(res,await endpoint(req));
}
