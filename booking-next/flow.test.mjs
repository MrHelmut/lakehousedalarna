import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createHmac } from 'node:crypto';
import { BookingFlow, MemoryStore, quote, deadlineMs, paymentSchedule } from './core.mjs';
import { FakeStripe, StripeSandbox, verifyWebhook } from './stripe-sandbox.mjs';
import { bookingConfirmation } from './confirmation.mjs';
const pricing=JSON.parse(await fs.readFile(new URL('./pricing-snapshot.json',import.meta.url)));
const owner={uid:'synthetic-owner',role:'owner'};
function fixture(){
  let time=Date.parse('2026-12-20T17:00:00Z'), now=()=>time;
  const stripe=new FakeStripe(now),store=new MemoryStore();
  let calendar={coverage_start:'2026-12-20',coverage_end:'2027-12-20',updated_at:new Date(time).toISOString(),booked_dates:[],blocked_ranges:[]};
  const flow=new BookingFlow({stripe,store,pricing,calendar:async()=>calendar,now});
  const input={arrival:'2027-01-07',departure:'2027-01-10',adults:4,children:0,name:'Synthetic Guest',email:'guest@example.invalid',phone:'+460000000',country:'SE',message:'Test data only',termsAccepted:true,language:'sv',termsVersion:'sandbox-v1'};
  async function start(overrides={}){const data={...input,...overrides};const q=await flow.quote(data);return flow.start({...data,expectedTotal:q.total,expectedDeposit:q.deposit});}
  async function authorized(){const r=await start();const id='cs_test_'+r.id;await stripe.authorize(id);await flow.checkoutCompleted(r.id,id);return r.id;}
  return {flow,store,stripe,input,start,authorized,now,advance:ms=>{time+=ms;calendar.updated_at=new Date(time).toISOString();},calendar};
}
test('server quote preserves existing prices, 20% weekend discount, 25% deposit and balance',()=> {
  const {input,now}=fixture(),q=quote(input,pricing,now());
  assert.equal(q.accommodation,940080);assert.equal(q.cleaning,85000);assert.equal(q.linen,60000);
  assert.equal(q.total,1085080);assert.equal(q.deposit,271270);assert.equal(q.balance,813810);
});
test('mixed campaign nights and non-campaign fee behavior',()=>{
  const {input,now}=fixture();
  const q=quote({...input,arrival:'2027-01-06',departure:'2027-01-08'},pricing,now());
  assert.equal(q.discount,Math.round(391700*.15)+Math.round(391700*.2));
  assert.equal(quote({...input,arrival:'2027-02-01',departure:'2027-02-03'},pricing,now()).discount,0);
});
test('short-notice balance has an exact Stockholm deadline before arrival, including daylight saving',()=>{
  const q={arrival:'2027-01-08',total:1000000,deposit:250000,balance:750000};
  const winter=paymentSchedule(q,Date.parse('2027-01-07T21:00:00Z'));
  assert.equal(winter[1].dueAt,Date.parse('2027-01-07T23:00:00Z'));
  const summer=paymentSchedule({...q,arrival:'2027-03-29'},Date.parse('2027-03-28T18:00:00Z'));
  assert.equal(summer[1].dueAt,Date.parse('2027-03-28T22:00:00Z'));
  const nearNext=paymentSchedule({...q,arrival:'2027-07-12'},Date.parse('2027-06-11T19:00:00Z'));
  assert.equal(nearNext[1].dueAt,Date.parse('2027-06-11T22:00:00Z'));
  assert.equal(nearNext[1].noLaterThanDate,'2027-06-12');
  assert.equal(nearNext.reduce((sum,p)=>sum+p.amount,0),q.total);
});
test('card review is shortened before imminent arrival and ordinary enquiries remain possible',async()=>{
  const f=fixture();
  f.advance(Date.parse('2027-01-06T16:00:00Z')-f.now());
  const id=await f.authorized();
  assert.equal(f.store.data.get(id).expiresAt,Date.parse('2027-01-06T23:00:00Z'));
  f.advance(Date.parse('2027-01-06T23:00:00Z')-f.now());
  await assert.rejects(f.flow.approve(id,owner,true),{code:'state'});
  assert.equal(f.stripe.captures,0);
  await assert.rejects(f.flow.quote(f.input),{code:'dates'});
});
test('manual authorization does not capture or confirm until verified owner approval',async()=>{
  const f=fixture(),id=await f.authorized();
  assert.equal(f.stripe.captures,0);assert.equal(f.store.data.get(id).status,'pending_review');
  assert.equal(f.store.data.get(id).expiresAt-f.now(),deadlineMs);
  assert.equal(f.store.outbox.size,1);
  await assert.rejects(f.flow.approve(id,{uid:'other',role:'cleaner'},true),{code:'owner'});
  await assert.rejects(f.flow.approve(id,owner,false),{code:'owner'});
  assert.equal(await f.flow.approve(id,owner,true),'confirmed');
  assert.equal(f.stripe.captures,1);assert.equal(f.store.data.get(id).paid,271270);
  const plan=f.store.data.get(id).paymentSchedule;assert.equal(plan[1].amount,813810);assert.equal(plan[1].dueAt,f.now()+48*3600000);assert.equal(plan[1].beforeCheckin,true);
  assert.equal(await f.flow.approve(id,owner,true),'confirmed');
  assert.equal(f.stripe.captures,1);assert.equal(f.store.outbox.size,2);
});
test('long, medium and short-notice instalments add up exactly without later debits',()=>{
  const q={arrival:'2027-07-12',deposit:250001,total:1000003,balance:750002};
  const long=paymentSchedule(q,Date.parse('2026-12-20T17:00:00Z'));
  assert.equal(long[1].dueDate,'2027-04-13');assert.equal(long[2].dueDate,'2027-06-12');
  assert.equal(long.reduce((sum,p)=>sum+p.amount,0),q.total);
  const medium=paymentSchedule(q,Date.parse('2027-05-01T10:00:00Z'));
  assert(medium[1].dueAt);assert.equal(medium[1].noLaterThanDate,'2027-06-12');
  const short=paymentSchedule(q,Date.parse('2027-07-10T10:00:00Z'));
  assert.equal(short.length,2);assert.equal(short[1].amount,q.balance);assert.equal(short[1].beforeCheckin,true);
});
test('confirmation content is only generated for a paid, verified booking in all five languages',async()=>{
  const f=fixture(),id=await f.authorized();
  assert.throws(()=>bookingConfirmation(f.store.data.get(id)));
  await f.flow.approve(id,owner,true);
  for(const language of ['sv','en','de','nl','fr']){
    const r=structuredClone(f.store.data.get(id));r.guest.language=language;
    const message=bookingConfirmation(r);
    assert.equal(message.to,'guest@example.invalid');
    assert.match(message.text,/2027-01-07/);assert.match(message.text,/2027-01-10/);
    assert.match(message.subject,/Lake House Dalarna/);
  }
});
test('declining cancels authorization, never captures and reopens dates',async()=>{
  const f=fixture(),id=await f.authorized();assert.equal(await f.flow.decline(id,owner),'rejected');
  assert.equal(f.stripe.captures,0);assert.equal(f.stripe.cancels,1);
  assert.equal(f.store.data.get(id).status,'rejected');await f.start();
});
test('24 hour expiry releases authorization without capturing',async()=>{
  const f=fixture(),id=await f.authorized();f.advance(deadlineMs+1);
  await assert.rejects(f.flow.approve(id,owner,true),{code:'state'});
  assert.deepEqual(await f.flow.reconcile(),[]);
  assert.equal(f.store.data.get(id).status,'expired');assert.equal(f.stripe.captures,0);
});
test('overlapping requests cannot both reserve identical dates even concurrently',async()=>{
  const f=fixture(),results=await Promise.allSettled([f.start(),f.start()]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(f.store.data.size,1);
});
test('overlap excludes adjacent checkout and check-in',async()=>{
  const f=fixture();await f.start();await f.start({arrival:'2027-01-10',departure:'2027-01-12'});assert.equal(f.store.data.size,2);
});
test('new conflict in Airbnb prevents approval; no capture',async()=>{
  const f=fixture(),id=await f.authorized();f.calendar.booked_dates.push('2027-01-08');
  await assert.rejects(f.flow.approve(id,owner,true),{code:'unavailable'});assert.equal(f.stripe.captures,0);
});
test('owner portal booking conflicts block checkout',async()=>{
  const f=fixture();f.store.entries.push({id:'owner-x',status:'confirmed',arrival:'2027-01-08',departure:'2027-01-11'});
  await assert.rejects(f.start(),{code:'unavailable'});
});
test('stale or invalid calendar or dates outside coverage are fail-closed',async()=>{
  const f=fixture();f.calendar.updated_at='2026-12-18T00:00:00Z';await assert.rejects(f.start(),{code:'calendar'});
  const g=fixture();await assert.rejects(g.start({arrival:'2027-12-21',departure:'2027-12-23'}),{code:'calendar'});
  await assert.rejects(g.start({arrival:'2027-02-30',departure:'2027-03-03'}),{code:'dates'});
});
test('rejects invalid party, missing agreement and changed client-side price',async()=>{
  const f=fixture();await assert.rejects(f.start({adults:4,children:3}),{code:'guests'});
  await assert.rejects(f.start({termsAccepted:false}),{code:'terms'});
  await assert.rejects(f.flow.start({...f.input,expectedTotal:1,expectedDeposit:1}),{code:'price_changed'});
  assert.equal(f.store.data.size,0);
});
test('duplicate webhook cannot duplicate notification or payment',async()=>{
  const f=fixture(),id=await f.authorized();await f.flow.checkoutCompleted(id,'cs_test_'+id);
  assert.equal(f.store.outbox.size,1);assert.equal(f.stripe.captures,0);
});
test('authorization requires a real timestamp and full uncaptured deposit',async()=>{
  for(const [key,value] of [['authorizedAt',NaN],['authorizedAt',0],['captureBefore',NaN],['amountCapturable',1],['amountReceived',1]]){
    const f=fixture(),r=await f.start(),session='cs_test_'+r.id;
    await f.stripe.authorize(session);f.stripe.payments.get('pi_test_'+r.id)[key]=value;
    await assert.rejects(f.flow.checkoutCompleted(r.id,session),{code:'payment'});assert.equal(f.store.outbox.size,0);assert.equal(f.stripe.captures,0);
  }
});
test('reconciliation retries interrupted cancellation and never captures',async()=>{
  const f=fixture(),id=await f.authorized(),cancel=f.stripe.cancel.bind(f.stripe);
  f.stripe.cancel=async()=>{throw Error('Network failed before cancellation');};
  await assert.rejects(f.flow.decline(id,owner));assert.equal(f.store.data.get(id).status,'declining');
  f.stripe.cancel=cancel;await f.flow.reconcileOne(id);
  assert.equal(f.store.data.get(id).status,'rejected');assert.equal(f.stripe.cancels,1);assert.equal(f.stripe.captures,0);
});
test('late checkout event releases the hold rather than leaving the dates permanently blocked',async()=>{
  const f=fixture(),r=await f.start(),session='cs_test_'+r.id;await f.stripe.authorize(session);f.advance(deadlineMs+1000);
  assert.equal(await f.flow.checkoutCompleted(r.id,session),'expired');assert.equal(f.store.data.get(r.id).status,'expired');assert.equal(f.stripe.captures,0);assert.equal(f.stripe.cancels,1);assert.equal(f.store.outbox.get(r.id+':guest_expired').kind,'guest_expired');
  await f.start();
});
test('interrupted owner approval never initiates capture during reconciliation; after deadline cancel verified hold',async()=>{
  const f=fixture(),id=await f.authorized();f.stripe.capture=async()=>{throw Error('Network failed before capture');};
  await assert.rejects(f.flow.approve(id,owner,true));assert.equal(f.store.data.get(id).status,'approving');
  await f.flow.reconcileOne(id);assert.equal(f.store.data.get(id).status,'approving');assert.equal(f.stripe.captures,0);
  f.advance(deadlineMs+1);await f.flow.reconcileOne(id);assert.equal(f.store.data.get(id).status,'expired');assert.equal(f.stripe.captures,0);assert.equal(f.stripe.cancels,1);
});
test('payment independently canceled before expiry reopens calendar without capturing',async()=>{
  const f=fixture(),id=await f.authorized();await f.stripe.cancel(f.store.data.get(id).paymentId);await f.flow.reconcileOne(id);assert.equal(f.store.data.get(id).status,'expired');assert.equal(f.stripe.captures,0);assert.equal(f.store.outbox.get(id+':guest_expired').kind,'guest_expired');await f.start();
});
test('payment metadata, amount, currency and live-mode mismatches rejected',async()=>{
  for(const [key,value] of [['amount',1],['bookingId','different'],['currency','usd'],['livemode',true],['captureMethod','automatic']]){
    const f=fixture(),r=await f.start(),session='cs_test_'+r.id;
    await f.stripe.authorize(session);f.stripe.payments.get('pi_test_'+r.id)[key]=value;
    await assert.rejects(f.flow.checkoutCompleted(r.id,session),{code:'payment_mismatch'});
  }
});
test('ambiguous capture response reconciles a successful payment exactly once',async()=>{
  const f=fixture(),id=await f.authorized(),capture=f.stripe.capture.bind(f.stripe);
  f.stripe.capture=async(...args)=>{await capture(...args);throw Error('Network failed after capture');};
  await assert.rejects(f.flow.approve(id,owner,true));assert.equal(f.store.data.get(id).status,'approving');
  assert.deepEqual(await f.flow.reconcile(),[]);assert.equal(f.store.data.get(id).status,'confirmed');
  assert.equal(f.stripe.captures,1);assert.equal(f.store.outbox.size,2);
});
test('abandoned checkout expires and opens dates; webhook reconciliation finds authorization',async()=>{
  const f=fixture(),r=await f.start();f.advance(36*60000);await f.flow.reconcile();
  assert.equal(f.store.data.get(r.id).status,'expired');
  const s=await f.start();await f.stripe.authorize('cs_test_'+s.id);await f.flow.reconcile();
  assert.equal(f.store.data.get(s.id).status,'pending_review');
});
test('signed webhook rejects tampering, old timestamps and live events',()=>{
  const raw=Buffer.from(JSON.stringify({livemode:false,type:'checkout.session.completed'})),secret='whsec_synthetic',now=Date.now(),t=Math.floor(now/1000);
  const sign=(payload,ts)=>'t='+ts+',v1='+createHmac('sha256',secret).update(ts+'.').update(payload).digest('hex');
  assert.equal(verifyWebhook(raw,sign(raw,t),secret,now).type,'checkout.session.completed');
  assert.throws(()=>verifyWebhook(Buffer.from('{}'),sign(raw,t),secret,now));
  assert.throws(()=>verifyWebhook(raw,sign(raw,t-1000),secret,now));
  const live=Buffer.from('{"livemode":true}');assert.throws(()=>verifyWebhook(live,sign(live,t),secret,now));
});
test('Stripe API adapter uses test-only key, correct account, manual capture and exact deposit',async()=>{
  assert.throws(()=>new StripeSandbox({key:'sk_live_fake',accountId:'acct_test',successUrl:'https://staging.invalid/ok',cancelUrl:'https://staging.invalid/cancel'}));
  const calls=[],adapter=new StripeSandbox({key:'sk_test_fake',accountId:'acct_test',successUrl:'https://staging.invalid/ok',cancelUrl:'https://staging.invalid/cancel',
    fetcher:async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>url.endsWith('/account')?{id:'acct_test'}:{id:'cs_test_fake',url:'https://checkout.stripe.com/test',livemode:false}};}});
  await adapter.create({id:'example',deposit:271270,guest:{email:'fake@example.invalid'},checkoutExpiresAt:Date.now()+35*60000});
  const body=calls[1].options.body;
  assert.equal(body.get('payment_intent_data[capture_method]'),'manual');assert.equal(body.get('line_items[0][price_data][unit_amount]'),'271270');
  assert.equal(body.get('payment_method_types[0]'),'card');assert.equal(calls[1].options.headers['Idempotency-Key'],'checkout-example');
});
