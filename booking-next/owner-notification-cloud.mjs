// Dedicated IAM-private test mail function; no Stripe or payment access.
import {initializeApp,getApps} from 'firebase-admin/app';
import {getFirestore,FieldValue} from 'firebase-admin/firestore';
import {FirestoreStageStore} from './firestore-store.mjs';
import {STAGE_PROJECT,STAGE_DATABASE,assertStageTarget} from './stage-config.mjs';
import {makeOwnerReviewTestMailer,makeOwnerReviewTestWorker} from './owner-notification.mjs';
let handler;
export async function bookingPrivateOwnerReviewMail(req,res){
  res.set('Cache-Control','no-store');res.set('X-Content-Type-Options','nosniff');
  try{
    if(process.env.PILOT_MAIL_MODE!=='isolated-owner-review-test-only'||process.env.BOOKING_TEST_PROJECT!==STAGE_PROJECT)throw Error('Explicit test mode required');
    // Gen 2 does not necessarily inject a project environment variable.
    // A configured explicit project is obligatory above; SDK target remains fixed.
    assertStageTarget(process.env.GCLOUD_PROJECT||process.env.GOOGLE_CLOUD_PROJECT||process.env.BOOKING_TEST_PROJECT,STAGE_DATABASE);
    if(!handler){
      const app=getApps().find(a=>a.name==='booking-owner-review-mail')||initializeApp({projectId:STAGE_PROJECT},'booking-owner-review-mail');
      const db=getFirestore(app,STAGE_DATABASE),store=new FirestoreStageStore({db,projectId:STAGE_PROJECT,serverTimestamp:()=>FieldValue.serverTimestamp()});
      const mailer=makeOwnerReviewTestMailer({key:process.env.PILOT_RESEND_KEY,ownerInbox:process.env.PILOT_MAIL_TO});
      handler=makeOwnerReviewTestWorker({store,mailer});
    }
    const out=await handler({method:req.method,path:req.path,raw:req.rawBody||Buffer.alloc(0)});
    res.status(out.status).json(out.body);
  }catch{res.status(503).json({error:'Private test mail service not configured'});}
}

