import test from 'node:test';
import assert from 'node:assert/strict';
import {makeOwnerReviewTestMailer,makeOwnerReviewTestWorker} from './owner-notification.mjs';
const now=()=>Date.parse('2026-12-20T20:00:00Z');
const item={id:'synthetic-1',status:'pending_review',guest:{name:'SYNTHETIC Notice',email:'guest@example.invalid'},
  arrival:'2027-01-07',departure:'2027-01-10',guests:2,total:1000000,deposit:250000,expiresAt:now()+86400000};
function fixture(booking=item,{fail=false}={}){
  let state='queued',sent=0,body;
  const store={queuedOwnerReviewIds:async()=>state==='queued'?[booking.id]:[],
    claimOwnerReview:async()=>{if(state!=='queued')return null;state='sending';return booking;},
    finishOwnerReview:async(id,s)=>{assert.equal(id,booking.id);if(state==='sending')state=s;}};
  const mailer=makeOwnerReviewTestMailer({key:'re_synthetic_key_123',ownerInbox:'owner@example.invalid',now,
    fetcher:async(url,opt)=>{assert.equal(url,'https://api.resend.com/emails');assert.equal(opt.redirect,'error');
      assert.equal(opt.headers['Idempotency-Key'],'booking-next-test-owner-review/'+booking.id);
      body=JSON.parse(opt.body);sent++;
      if(fail)throw Error('network uncertain');
      return {ok:true,json:async()=>({id:'mock-mail-id'})};}});
  const run=makeOwnerReviewTestWorker({store,mailer,now});
  const call=(path='/notify-owner',raw='{}')=>run({method:'POST',path,raw:Buffer.from(raw)});
  return {call,state:()=>state,sent:()=>sent,body:()=>body};
}
test('owner alert fixed destination, correct amounts and deadline, never guest or one-click approval link',async()=>{
  const f=fixture();
  const result=await f.call();
  assert.deepEqual(result.body,{testOnly:true,examined:1,sent:1,requiresAttention:0});
  assert.equal(f.state(),'sent');assert.equal(f.sent(),1);
  assert.deepEqual(f.body().to,['owner@example.invalid']);
  assert.equal(f.body().subject,'TEST - Ny bokningsf\u00f6rfr\u00e5gan att granska');
  assert(f.body().text.includes('En fiktiv bokningsf\u00f6rfr\u00e5gan v\u00e4ntar p\u00e5 ditt godk\u00e4nnande.'));
  assert(!f.body().text.includes('\ufffd'));
  assert.match(f.body().text,/TEST/);assert.match(f.body().text,/2027-01-07/);
  assert.match(f.body().text,/2[\s\u00a0]500/);assert.match(f.body().text,/10[\s\u00a0]000/);
  assert(!f.body().text.includes(item.guest.email));assert(!f.body().text.includes('https://'));
  await f.call();assert.equal(f.sent(),1);
});
test('schedule tick only accepts empty input, ignores already closed/non-synthetic data and races claim once',async()=>{
  const f=fixture();
  assert.equal((await f.call('/notify-owner','{"recipient":"attacker@example.invalid"}')).status,400);
  assert.equal((await f.call('/notify-owner','{"id":"something"}')).status,400);
  assert.equal((await f.call('/owner/approve')).status,404);
  assert.equal(f.sent(),0);
  await Promise.all([f.call(),f.call()]);assert.equal(f.sent(),1);
  for(const bad of [{...item,status:'confirmed'},{...item,expiresAt:now()-1},{...item,guest:{...item.guest,email:'real@outside.invalid'}}]){
    const b=fixture(bad);await b.call();assert.equal(b.sent(),0);assert.equal(b.state(),'skipped');
  }
});
test('ambiguous owner mail delivery needs review instead of duplicate retries',async()=>{
  const f=fixture(item,{fail:true});
  const result=await f.call();assert.equal(result.status,503);assert.equal(f.state(),'needs_attention');
  await f.call();assert.equal(f.sent(),1);
});

