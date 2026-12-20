// Two separate, explicitly named Cloud Functions (Gen 2) for the pilot.
// API is IAM-private. Webhook receives only verified Stripe test events.
import { initializeApp,getApps } from 'firebase-admin/app';
import { getFirestore,FieldValue } from 'firebase-admin/firestore';
import { readFile } from 'node:fs/promises';
import { BookingFlow } from './core.mjs';
import { FirestoreStageStore } from './firestore-store.mjs';
import { StripeSandbox } from './stripe-sandbox.mjs';
import { makePrivatePilot,makePilotWebhook } from './private-pilot-api.mjs';
import { makePrivateExpiry } from './expiry-pilot.mjs';
import { makeResendTestMailer } from './resend-mail.mjs';
import { STAGE_PROJECT,STAGE_DATABASE,assertStageTarget } from './stage-config.mjs';

let basePromise,apiPromise,webhookPromise,expiryPromise;
async function base(){
  if(!basePromise)basePromise=(async()=>{
    if(process.env.BOOKING_TEST_PROJECT!==STAGE_PROJECT||process.env.PILOT_MODE!=='isolated-named-test-only')throw Error('Explicit isolated test mode required');
    assertStageTarget(process.env.GCLOUD_PROJECT||process.env.GOOGLE_CLOUD_PROJECT||process.env.BOOKING_TEST_PROJECT,STAGE_DATABASE);
    const app=getApps().find(a=>a.name==='booking-private-pilot')||initializeApp({projectId:STAGE_PROJECT},'booking-private-pilot');
    const db=getFirestore(app,STAGE_DATABASE),store=new FirestoreStageStore({db,projectId:STAGE_PROJECT,serverTimestamp:()=>FieldValue.serverTimestamp()});
    const origin=process.env.PILOT_ORIGIN;
    if(!/^https:\/\/[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.cloudshell\.dev$/.test(origin||''))throw Error('Private Cloud Shell preview only');
    const accountId=process.env.EXPECTED_STRIPE_TEST_ACCOUNT;
    if(accountId!=='acct_1UE7nrA4UpAzEjLo')throw Error('Wrong Stripe test environment');
    const stripe=new StripeSandbox({key:process.env.PILOT_STRIPE_KEY,accountId,successUrl:origin+'/checkout-return',cancelUrl:origin+'/checkout-cancel'});
    const pricing=JSON.parse(await readFile(new URL('./pricing-snapshot.json',import.meta.url)));
    const calendar=async()=>({coverage_start:'2026-12-20',coverage_end:'2027-12-20',updated_at:new Date().toISOString(),booked_dates:['2027-03-10'],blocked_ranges:[]});
    const flow=new BookingFlow({store,stripe,pricing,calendar});
    const guard=async()=>db.runTransaction(async tx=>{
      const ref=db.doc('bookingNextLimits/private-pilot-'+new Date().toISOString().slice(0,10));
      const snap=await tx.get(ref),n=snap.exists?snap.data().count:0;
      if(!Number.isInteger(n)||n>=120)return false;tx.set(ref,{count:n+1,updatedAt:FieldValue.serverTimestamp()});return true;
    });
    return {flow,store,guard,accountId};
  })();
  return basePromise;
}
function send(res,out){res.set('Cache-Control','no-store');res.set('X-Content-Type-Options','nosniff');res.status(out.status).json(out.body);}
export async function bookingPrivatePilot(req,res){
  try{
    if(!apiPromise)apiPromise=(async()=>{
      const {flow,store,guard}=await base();let mailer;
      if(process.env.PILOT_MAIL_ENABLED==='true')mailer=makeResendTestMailer({key:process.env.PILOT_RESEND_KEY,testRecipient:process.env.PILOT_MAIL_TO,replyTo:process.env.PILOT_REPLY_TO});
      return makePrivatePilot({flow,store,pilotToken:process.env.PILOT_SHARED_TOKEN,guard,mailer});
    })();
    const handler=await apiPromise;
    const out=await handler({method:req.method,path:req.path,headers:req.headers,raw:req.rawBody||Buffer.alloc(0)});send(res,out);
  }catch{send(res,{status:503,body:{error:'Private pilot not configured'}});}
}
export async function bookingPrivateWebhook(req,res){
  try{
    if(!webhookPromise)webhookPromise=(async()=>{
      const {flow,store,accountId}=await base();const webhookSecret=process.env.PILOT_WEBHOOK_KEY;
      if(!/^whsec_[a-zA-Z0-9]{20,}$/.test(webhookSecret||''))throw Error('Test webhook secret required');
      return makePilotWebhook({flow,store,webhookSecret,expectedAccount:accountId});
    })();
    const handler=await webhookPromise;
    const out=await handler({method:req.method,path:req.path,headers:req.headers,raw:req.rawBody||Buffer.alloc(0)});send(res,out);
  }catch{send(res,{status:503,body:{error:'Test webhook not configured'}});}
}

// Separate IAM-private function. Only its scheduler identity and project admins
// can invoke it; it has no guest/owner routes or ability to capture a payment.
export async function bookingPrivateExpiry(req,res){
  try{
    if(process.env.PILOT_EXPIRY_MODE!=='isolated-named-test-expiry-only')throw Error('Explicit expiry test mode required');
    if(!expiryPromise)expiryPromise=(async()=>{const {flow,store}=await base();return makePrivateExpiry({flow,store});})();
    const handler=await expiryPromise;
    send(res,await handler({method:req.method,path:req.path,raw:req.rawBody||Buffer.alloc(0)}));
  }catch{send(res,{status:503,body:{error:'Test expiry not configured'}});}
}
