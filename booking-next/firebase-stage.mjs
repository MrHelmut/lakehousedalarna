// Deployment candidate: same Firebase project, exclusively a dedicated NAMED database.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getAppCheck } from 'firebase-admin/app-check';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { readFile } from 'node:fs/promises';
import { BookingFlow } from './core.mjs';
import { FirestoreStageStore } from './firestore-store.mjs';
import { StripeSandbox } from './stripe-sandbox.mjs';
import { makeHandler } from './http-api.mjs';
import { STAGE_DATABASE, STAGE_RUNTIME, assertStageTarget, verifyStageIdentity } from './stage-config.mjs';
export { bookingPrivatePilot,bookingPrivateWebhook,bookingPrivateExpiry } from './private-pilot-cloud.mjs';
export { bookingPrivateOwnerReviewMail } from './owner-notification-cloud.mjs';

const stripeKey=defineSecret('STRIPE_TEST_KEY'), webhook=defineSecret('STRIPE_TEST_WEBHOOK');
let instance;
async function setup(){
  if(instance)return instance;
  const projectId=process.env.GCLOUD_PROJECT;
  assertStageTarget(projectId,STAGE_DATABASE);
  const app=initializeApp({projectId}),db=getFirestore(app,STAGE_DATABASE);
  const store=new FirestoreStageStore({db,projectId,serverTimestamp:()=>FieldValue.serverTimestamp()});
  const pricing=JSON.parse(await readFile(new URL('./pricing-snapshot.json',import.meta.url)));
  const stripe=new StripeSandbox({key:stripeKey.value(),accountId:process.env.EXPECTED_STRIPE_TEST_ACCOUNT,
    successUrl:process.env.STAGING_ORIGIN+'/checkout-return.html',cancelUrl:process.env.STAGING_ORIGIN+'/checkout-cancel.html'});
  const calendar=async()=>{
    // Synthetic or explicitly sanitized staging calendar only; no live bookings.
    const snap=await db.doc('bookingNextFixtures/availability').get();
    return snap.exists?snap.data():null;
  };
  const flow=new BookingFlow({store,stripe,pricing,calendar});
  const ownerAuth=async headers=>{
    try {
      const token=headers.authorization?.match(/^Bearer (.+)$/)?.[1];
      if(!token)return null;
      const identity=await getAuth(app).verifyIdToken(token);
      if(!verifyStageIdentity(identity,process.env.EXPECTED_TEST_OWNER_UID))return null;
      const member=await db.doc('members/'+identity.uid).get();
      return member.exists&&member.data().active===true&&member.data().role==='owner'?{uid:identity.uid,role:'owner'}:null;
    }catch{return null;}
  };
  const guestGuard=async headers=>{
    try{
      if(headers.origin!==process.env.STAGING_ORIGIN)return false;
      const token=headers['x-firebase-appcheck'];
      if(!token)return false;
      const claim=await getAppCheck(app).verifyToken(token);
      if(!process.env.EXPECTED_TEST_APP_ID||claim.appId!==process.env.EXPECTED_TEST_APP_ID)return false;
      // Staging is private to the verified owner, even when simulating a guest.
      if(!(await ownerAuth(headers)))return false;
      const ref=db.doc('bookingNextLimits/'+new Date().toISOString().slice(0,10));
      return db.runTransaction(async tx=>{
        const snap=await tx.get(ref),count=snap.exists?snap.data().count:0;
        if(!Number.isInteger(count)||count>=100)return false;
        tx.set(ref,{count:count+1,updatedAt:FieldValue.serverTimestamp()});return true;
      });
    }catch{return false;}
  };
  const api=makeHandler({flow,store,ownerAuth,guestGuard,webhookSecret:webhook.value()});
  instance={flow,api};return instance;
}
export const bookingNextTestApi=onRequest({region:'europe-north1',serviceAccount:STAGE_RUNTIME,secrets:[stripeKey,webhook],cors:false,maxInstances:1,minInstances:0,concurrency:4,timeoutSeconds:60,memory:'256MiB'},async(req,res)=>{
  res.set('Cache-Control','no-store');
  if(req.headers.origin===process.env.STAGING_ORIGIN){
    res.set('Access-Control-Allow-Origin',process.env.STAGING_ORIGIN);
    res.set('Access-Control-Allow-Methods','POST,OPTIONS');
    res.set('Access-Control-Allow-Headers','Content-Type,Authorization,X-Firebase-AppCheck');
  }
  if(req.method==='OPTIONS'){res.status(204).end();return;}
  try{
    const {api}=await setup(),out=await api({method:req.method,path:req.path,headers:req.headers,raw:req.rawBody});
    res.status(out.status).json(out.body);
  }catch{res.status(503).json({error:'Staging service not configured'});}
});
// No scheduled service or customer mail delivery in staging. Reconcile manually.
