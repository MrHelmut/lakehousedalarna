import test from 'node:test';
import assert from 'node:assert/strict';
import { makePreview } from './preview.mjs';
import { makePrivateExpiry } from './expiry-pilot.mjs';

const guest={arrival:'2027-01-07',departure:'2027-01-10',adults:4,children:0,name:'SYNTHETIC Timer',email:'timer@example.invalid',phone:'+4600000',country:'SE',message:'test only',termsAccepted:true,language:'sv'};
async function setup(){
  const {flow,store,stripe}=await makePreview();let clock=flow.now();
  flow.now=()=>clock;stripe.now=()=>clock;
  const q=await flow.quote(guest),start=await flow.start({...guest,expectedTotal:q.total,expectedDeposit:q.deposit,termsVersion:q.termsVersion});
  const session='cs_test_'+start.id;await stripe.authorize(session);await flow.checkoutCompleted(start.id,session);
  const expire=makePrivateExpiry({flow,store,now:()=>clock});
  const call=(path='/expire',raw='{}',method='POST')=>expire({method,path,raw:Buffer.from(raw)});
  return {flow,store,stripe,id:start.id,call,setClock:value=>{clock=value;}};
}

test('expiry tick only releases due synthetic reservations; cannot select bookings or set clock',async()=>{
  const {store,stripe,id,call,setClock}=await setup();
  const due=store.data.get(id).expiresAt;
  assert.equal((await call('/owner/approve')).status,404);
  assert.equal((await call('/expire','{"now":0}')).status,400);
  assert.equal((await call('/expire','{}','GET')).status,404);
  setClock(due-1);assert.deepEqual((await call()).body,{testOnly:true,examined:0,expired:0,requiresAttention:0});
  assert.equal(store.data.get(id).status,'pending_review');
  setClock(due);assert.deepEqual((await call()).body,{testOnly:true,examined:1,expired:1,requiresAttention:0});
  assert.equal(store.data.get(id).status,'expired');assert.equal(stripe.captures,0);assert.equal(stripe.cancels,1);
  assert.equal((await stripe.retrievePayment(store.data.get(id).paymentId)).status,'canceled');
  assert.equal((await call()).body.expired,0);assert.equal(stripe.cancels,1);
  assert.equal(store.outbox.has(id+':guest_confirmed'),false);
});

test('expiry retries uncertain cancellation only and never captures',async()=>{
  const {store,stripe,id,call,setClock}=await setup();setClock(store.data.get(id).expiresAt);
  const cancel=stripe.cancel.bind(stripe);let first=true;
  stripe.cancel=async(...args)=>{if(first){first=false;throw Error('uncertain');}return cancel(...args);};
  const failed=await call();assert.equal(failed.status,503);assert.equal(store.data.get(id).status,'declining');
  const retried=await call();assert.equal(retried.status,200);assert.equal(retried.body.expired,1);assert.equal(store.data.get(id).status,'expired');
  assert.equal(stripe.captures,0);assert.equal(stripe.cancels,1);
});

test('expiry ignores a non-synthetic reservation even when it is marked due',async()=>{
  const {store,stripe,id,call,setClock}=await setup();const r=store.data.get(id);
  r.guest.email='non-synthetic@outside.invalid';setClock(r.expiresAt);
  assert.equal((await call()).body.examined,0);assert.equal(store.data.get(id).status,'pending_review');assert.equal(stripe.captures,0);assert.equal(stripe.cancels,0);
});
