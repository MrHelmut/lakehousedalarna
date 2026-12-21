import test from 'node:test';
import assert from 'node:assert/strict';
import {makeLiveReconcileWorker} from './live-reconcile-worker.mjs';
const now=1000000,request=(path,body={})=>({method:'POST',path,raw:Buffer.from(JSON.stringify(body))});
test('private reconcile worker processes only bounded priority rows, no caller-selected targets',async()=>{
 const rows=[...Array.from({length:8},(_,i)=>({id:'checkout-'+i,status:'checkout_open',createdAt:i,checkoutExpiresAt:now+1000})),{id:'expired-review',status:'pending_review',expiresAt:now-1,createdAt:100},{id:'declining',status:'declining',createdAt:100},{id:'ok-review',status:'pending_review',expiresAt:now+10000,createdAt:0},{id:'confirmed',status:'confirmed',createdAt:0}],calls=[];
 const store={productionScope:true,transaction:async f=>f({requests:()=>rows})},flow={mode:'live',reconcileOne:async id=>calls.push(id)};
 const run=makeLiveReconcileWorker({flow,store,now:()=>now});
 assert.equal((await run(request('/reconcile',{id:'confirmed'}))).status,400);assert.equal((await run(request('/owner/approve'))).status,404);assert.equal(calls.length,0);
 assert.deepEqual((await run(request('/reconcile'))).body,{examined:6,remaining:4,attention:0});assert.deepEqual(calls.slice(0,2),['expired-review','declining']);assert(!calls.includes('ok-review'));
});
test('uncertain rows and failed reconcile attempts report review, never initiate capture',async()=>{
 let calls=0;const rows=[{id:'attention',status:'needs_attention'},{id:'declining',status:'declining'}];const run=makeLiveReconcileWorker({flow:{mode:'live',reconcileOne:async()=>{calls++;throw Error('Network failed');}},store:{productionScope:true,transaction:async f=>f({requests:()=>rows})},now:()=>now});
 const result=await run(request('/reconcile'));assert.equal(result.status,503);assert.equal(result.body.attention,2);assert.equal(calls,1);
});
