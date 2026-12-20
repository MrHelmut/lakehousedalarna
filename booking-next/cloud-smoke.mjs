// Real Firestore test, fake payment gateway. No real card, email or production data.
// Run with an authenticated service account limited to booking-next-test.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { Firestore,FieldValue } from '@google-cloud/firestore';
import { GoogleAuth,OAuth2Client } from 'google-auth-library';
import { STAGE_PROJECT,STAGE_DATABASE,STAGE_RUNTIME,assertStageTarget } from './stage-config.mjs';
import { FirestoreStageStore } from './firestore-store.mjs';
import { BookingFlow } from './core.mjs';
import { FakeStripe } from './stripe-sandbox.mjs';
import { bookingConfirmation } from './confirmation.mjs';

if(process.env.BOOKING_TEST_DATABASE!==STAGE_DATABASE||process.env.GOOGLE_CLOUD_PROJECT!==STAGE_PROJECT)throw Error('Explicit named test database and project required');
assertStageTarget(process.env.GOOGLE_CLOUD_PROJECT,process.env.BOOKING_TEST_DATABASE);
// Request a short-lived access token as the test-only service account; never print or persist it.
const accessToken=execFileSync('gcloud',['auth','print-access-token','--impersonate-service-account='+STAGE_RUNTIME,'--quiet'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
if(!accessToken)throw Error('Missing test token');
const probe='__booking_next_access_probe__/'+randomUUID();
for(const [database,expected] of [[STAGE_DATABASE,404],['(default)',403]]){
  const response=await fetch('https://firestore.googleapis.com/v1/projects/'+STAGE_PROJECT+'/databases/'+database+'/documents/'+probe,{headers:{Authorization:'Bearer '+accessToken}});
  assert.equal(response.status,expected,'Unexpected permission on '+database+'; stopping without accessing live data');
}
console.log('PASS: test identity can access named database; default database access denied');
const client=new OAuth2Client();client.setCredentials({access_token:accessToken});
const auth=new GoogleAuth({authClient:client,projectId:STAGE_PROJECT});
const db=new Firestore({projectId:STAGE_PROJECT,databaseId:STAGE_DATABASE,auth});
const store=new FirestoreStageStore({db,projectId:STAGE_PROJECT,serverTimestamp:()=>FieldValue.serverTimestamp()});
const pricing=JSON.parse(await readFile(new URL('./pricing-snapshot.json',import.meta.url)));
let clock=Date.parse('2026-12-20T17:00:00Z');
const now=()=>clock, stripe=new FakeStripe(now);
const flow=new BookingFlow({store,stripe,pricing,now,calendar:async()=>({
  coverage_start:'2026-12-20',coverage_end:'2027-12-20',updated_at:new Date(clock).toISOString(),
  booked_dates:['2027-03-10'],blocked_ranges:[]
})});
const run=randomUUID().slice(0,8),owner={role:'owner',uid:'SYNTHETIC-CLOUD-TEST'};
const input={adults:2,children:2,name:'SYNTHETIC '+run,email:'test-'+run+'@example.invalid',phone:'+46000000',country:'SE',
  message:'Synthetic test only, never a real booking or cleaning',language:'sv',termsAccepted:true};
const day=n=>new Date(n).toISOString().slice(0,10);
const pick=async()=>{for(let n=Date.parse('2027-04-01');n<Date.parse('2027-11-30');n+=4*86400000){
  try {const d={...input,arrival:day(n),departure:day(n+2*86400000)},q=await flow.quote(d);return {d,q};}catch(e){if(e.code!=='unavailable')throw e;}
}throw Error('No synthetic dates available');};
const start=async()=>{const {d,q}=await pick(),r=await flow.start({...d,termsVersion:q.termsVersion,expectedTotal:q.total,expectedDeposit:q.deposit});
  const sessionId='cs_test_'+r.id;await stripe.authorize(sessionId);await flow.checkoutCompleted(r.id,sessionId);return {r,d,q};};
const a=await start();
assert.equal(stripe.captures,0);assert.equal((await db.doc('bookings/owner-bookingnext-'+a.r.id).get()).data().status,'reserved');
await assert.rejects(flow.quote(a.d),{code:'unavailable'});
assert.equal(await flow.approve(a.r.id,owner,true),'confirmed');
assert.equal(await flow.approve(a.r.id,owner,true),'confirmed');assert.equal(stripe.captures,1);
const verified=(await db.doc('bookingNextRequests/'+a.r.id).get()).data();
assert.equal(verified.status,'confirmed');assert.equal(verified.paid,a.q.deposit);
assert.equal((await db.doc('bookings/owner-bookingnext-'+a.r.id).get()).data().status,'confirmed');
assert.equal((await db.doc('ownerAvailability/owner-bookingnext-'+a.r.id).get()).data().active,true);
assert((await db.doc('bookingNextOutbox/'+a.r.id+'-guest_confirmed').get()).exists);
assert.equal(bookingConfirmation(verified).to,input.email);
const b=await start(); assert.equal(await flow.decline(b.r.id,owner),'rejected');
assert.equal((await db.doc('ownerAvailability/owner-bookingnext-'+b.r.id).get()).data().active,false);
await flow.quote(b.d);
const c=await start(); clock+=24*3600000+1000; assert.deepEqual(await flow.reconcile(),[]);
assert.equal((await db.doc('bookingNextRequests/'+c.r.id).get()).data().status,'expired');
assert.equal((await db.doc('ownerAvailability/owner-bookingnext-'+c.r.id).get()).data().active,false);
assert.equal(stripe.captures,1);assert.equal(stripe.cancels,2);
console.log('PASS: named Firestore test database; approval, rejection, expiry, overlap, mirror, confirmation and idempotent simulated capture. Synthetic run '+run);
await db.terminate();
