// Actual Stripe test-mode checkout, using only synthetic bookings and RAM storage.
// Invoke with a test secret obtained securely at runtime; never log it or store it.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { BookingFlow,MemoryStore } from './core.mjs';
import { StripeSandbox } from './stripe-sandbox.mjs';
import { bookingConfirmation } from './confirmation.mjs';

const testKey=readFileSync(0,'utf8').trim();
if(!/^sk_test_/.test(testKey||'')||process.env.STRIPE_SMOKE_ACCOUNT!=='acct_1UE7nrA4UpAzEjLo')throw Error('Explicit test-only Lake House Stripe account required');
const method=process.env.STRIPE_SMOKE_METHOD||'card';
if(!['card','klarna','paypal'].includes(method))throw Error('Explicit authorized sandbox payment method required');
const stripe=new StripeSandbox({key:testKey,accountId:process.env.STRIPE_SMOKE_ACCOUNT,methods:[method],successUrl:'https://example.invalid/booking-test-success',cancelUrl:'https://example.invalid/booking-test-cancel'});
await stripe.verifyAccount();
const pricing=JSON.parse(await readFile(new URL('./pricing-snapshot.json',import.meta.url)));
const store=new MemoryStore();let offset=0;
const now=()=>Date.now()+offset;
const flow=new BookingFlow({store,stripe,pricing,now,calendar:async()=>({coverage_start:'2026-12-20',coverage_end:'2027-12-20',updated_at:new Date(now()).toISOString(),booked_dates:[],blocked_ranges:[]})});
const run=randomUUID().slice(0,8), owner={role:'owner',uid:'SYNTHETIC-STRIPE-SMOKE'};
const guest={adults:2,children:2,name:'SYNTHETIC '+run,email:'stripe-test-'+run+'@example.invalid',phone:'+46000000',country:'SE',message:'TEST ONLY',language:'sv',termsAccepted:true};
const specs=[['approve','2027-04-04','2027-04-06'],['decline','2027-04-10','2027-04-12'],['expire','2027-04-18','2027-04-20']];
const jobs=[];
async function safeCleanup(){
  for(const job of jobs)try{
    const s=await stripe.sessionStatus(job.sessionId);
    if(s.livemode!==false)continue;
    if(s.status==='open')await stripe.request('checkout/sessions/'+encodeURIComponent(s.id)+'/expire',{},'expire-smoke-'+job.id);
    else if(s.status==='complete'&&s.payment_intent){const p=await stripe.retrievePayment(s.payment_intent);if(p.livemode===false&&p.status==='requires_capture'&&p.bookingId===job.id)await stripe.cancel(p.id,'cleanup-smoke-'+job.id);}
  }catch{console.log('Synthetic test cleanup requires review for '+job.kind);}
}
try{
  for(const [kind,arrival,departure] of specs){
    const input={...guest,arrival,departure},q=await flow.quote(input),started=await flow.start({...input,termsVersion:q.termsVersion,expectedTotal:q.total,expectedDeposit:q.deposit});
    const record=await store.transaction(tx=>tx.get(started.id));
    const session=await stripe.sessionStatus(record.sessionId);
    assert.equal(session.livemode,false);assert.equal(session.amount_total,q.deposit);assert.equal(session.currency,'sek');
    assert.equal(session.status,'open');assert.match(started.url,/^https:\/\/checkout\.stripe\.com\//);
    jobs.push({kind,id:record.id,sessionId:record.sessionId,deposit:q.deposit,input});
    console.log('TEST ONLY '+kind+' ('+(q.deposit/100).toFixed(2)+' SEK): '+started.url);
  }
  console.log('Complete the three test-only '+method+' checkout sessions using official simulated payment details; polling for 12 minutes.');
  const until=Date.now()+12*60*1000;
  while(Date.now()<until){
    for(const job of jobs.filter(j=>!j.authorized)){
      const session=await stripe.sessionStatus(job.sessionId);assert.equal(session.livemode,false);
      if(session.status==='complete'){
        const p=await stripe.retrieveSession(job.sessionId);assert.equal(p.status,'requires_capture');assert.equal(p.amountReceived,0);assert.equal(p.amount,job.deposit);assert.equal(p.amountCapturable,job.deposit);assert.equal(p.method,method);
        assert.equal(await flow.checkoutCompleted(job.id,job.sessionId),'pending_review');job.authorized=true;job.paymentId=p.id;
        console.log('PASS '+job.kind+': exact deposit authorized, not captured');
      }
    }
    if(jobs.every(j=>j.authorized))break;
    await delay(5000);
  }
  assert(jobs.every(j=>j.authorized),'Not all test sessions completed');
  const [a,b,c]=jobs;
  await assert.rejects(flow.quote(a.input),{code:'unavailable'});
  assert.equal(await flow.approve(a.id,owner,true),'confirmed');assert.equal(await flow.approve(a.id,owner,true),'confirmed');
  const paid=await stripe.retrievePayment(a.paymentId);assert.equal(paid.status,'succeeded');assert.equal(paid.amountReceived,a.deposit);
  const confirmed=await store.transaction(tx=>tx.get(a.id));assert.equal(confirmed.paid,a.deposit);assert.equal(bookingConfirmation(confirmed).to,guest.email);
  assert.equal(await flow.decline(b.id,owner),'rejected');const denied=await stripe.retrievePayment(b.paymentId);assert.equal(denied.status,'canceled');assert.equal(denied.amountReceived,0);await flow.quote(b.input);
  offset=24*3600000+1000;assert.deepEqual(await flow.reconcile(),[]);
  const expired=await stripe.retrievePayment(c.paymentId);assert.equal(expired.status,'canceled');assert.equal(expired.amountReceived,0);assert.equal((await store.transaction(tx=>tx.get(c.id))).status,'expired');
  console.log('PASS: actual Stripe '+method+' test checkout; approval/capture idempotency, decline, simulated 24-hour timeout/cancel and synthetic confirmation. No live charges, email or production data.');
}catch(error){console.error('Stripe smoke test failed: '+(error.code||error.name));process.exitCode=1;}
finally{await safeCleanup();}
