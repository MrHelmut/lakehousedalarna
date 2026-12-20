// Deployment candidate: not deployed. Dedicated Firebase stage project only.
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getAppCheck } from 'firebase-admin/app-check';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import { readFile } from 'node:fs/promises';
import { BookingFlow } from './core.mjs';
import { FirestoreStageStore } from './firestore-store.mjs';
import { StripeSandbox } from './stripe-sandbox.mjs';
import { makeHandler } from './http-api.mjs';

const stripeKey=defineSecret('STRIPE_TEST_KEY'), webhook=defineSecret('STRIPE_TEST_WEBHOOK');
let instance;
async function setup(){
  if(instance)return instance;
  const projectId=process.env.GCLOUD_PROJECT;
  if(!/^lake-house-dalarna-booking-test(?:-[a-z0-9]+)?$/.test(projectId||''))throw Error('Unsafe project for test deployment');
  const app=initializeApp({projectId}),db=getFirestore(app);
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
      const identity=await getAuth(app).verifyIdToken(token,true);
      if(identity.email_verified!==true)return null;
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
      return !!claim.appId;
    }catch{return false;}
  };
  const api=makeHandler({flow,store,ownerAuth,guestGuard,webhookSecret:webhook.value()});
  instance={flow,api};return instance;
}
export const bookingApi=onRequest({region:'europe-west1',secrets:[stripeKey,webhook],cors:false,maxInstances:2},async(req,res)=>{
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
export const bookingExpiry=onSchedule({schedule:'every 5 minutes',region:'europe-west1',secrets:[stripeKey,webhook]},async()=>{
  const {flow}=await setup();const errors=await flow.reconcile();if(errors.length)throw Error('Booking reconciliation requires operator review');
});
