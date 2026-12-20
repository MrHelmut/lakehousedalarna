import test from 'node:test';
import assert from 'node:assert/strict';
import { makeResendTestMailer,deliverTestConfirmation } from './resend-mail.mjs';

const booking={id:'synthetic-1',status:'confirmed',paid:250000,deposit:250000,total:1000000,guest:{name:'SYNTHETIC Guest',email:'synthetic@example.invalid',language:'sv'},arrival:'2027-07-12',departure:'2027-07-18',guests:4,paymentSchedule:[{kind:'deposit',amount:250000,paid:true},{kind:'installment',amount:250000,paid:false,dueDate:'2027-04-13'},{kind:'final',amount:500000,paid:false,dueDate:'2027-06-12'}]};
const recipient='test-inbox@example.invalid',replyTo='owner@example.invalid';
const opts={key:'re_synthetic-test-key',testRecipient:recipient,replyTo};
test('Resend uses fixed HTTPS endpoint, fixed test recipient, reply-to, and provider idempotency key',async()=>{
  let url,request,body;
  const mailer=makeResendTestMailer({...opts,fetchImpl:async(u,r)=>{url=u;request=r;body=JSON.parse(r.body);return {ok:true,json:async()=>({id:'synthetic-resend-id'})};}});
  const result=await mailer.send(booking);
  assert.equal(result.accepted,true);assert.equal(result.messageId,'synthetic-resend-id');assert.equal(url,'https://api.resend.com/emails');assert.equal(request.redirect,'error');assert.equal(request.headers['Idempotency-Key'],'booking-next-test-confirmation/synthetic-1');
  assert.deepEqual(body.to,[recipient]);assert.equal(body.reply_to,replyTo);assert.equal(body.from,'Lake House Dalarna <booking@lakehousedalarna.com>');assert.match(body.subject,/^TEST - /);assert.match(body.text,/2027-07-12/);assert.match(body.text,/2027-04-13/);assert.match(body.text,/2027-06-12/);
  await assert.rejects(mailer.send({...booking,status:'pending_review'}));
  await assert.rejects(mailer.send({...booking,guest:{...booking.guest,email:'real@other.example'}}));
  await assert.rejects(mailer.send({...booking,paid:0}));
  assert.throws(()=>makeResendTestMailer({...opts,testRecipient:'a@b.test,c@d.test'}));
  assert.throws(()=>makeResendTestMailer({...opts,from:'personal@otherdomain.example'}));
});

test('Resend rejects provider failure or missing acceptance ID',async()=>{
  await assert.rejects(makeResendTestMailer({...opts,fetchImpl:async()=>({ok:false})}).send(booking));
  await assert.rejects(makeResendTestMailer({...opts,fetchImpl:async()=>({ok:true,json:async()=>({})})}).send(booking));
});

test('outbox delivery claims once; a repeated approval never sends duplicate email',async()=>{
  let queue='queued',sendCount=0;
  const store={claimConfirmation:async()=>{if(queue!=='queued')return null;queue='sending';return booking;},finishConfirmation:async(id,status)=>{queue=status;}};
  const mailer={send:async()=>{sendCount++;return {accepted:true,messageId:'synthetic'};}};
  const outcomes=await Promise.all([deliverTestConfirmation({store,id:booking.id,mailer}),deliverTestConfirmation({store,id:booking.id,mailer})]);
  assert.deepEqual(outcomes.sort(),['already_handled_or_not_ready','sent']);assert.equal(sendCount,1);assert.equal(queue,'sent');
});

test('uncertain Resend outcome is not automatically retried and cannot undo payment confirmation',async()=>{
  let queue='queued',sendCount=0;
  const store={claimConfirmation:async()=>{if(queue!=='queued')return null;queue='sending';return booking;},finishConfirmation:async(id,status)=>{queue=status;}};
  const mailer={send:async()=>{sendCount++;throw Error('Connection interrupted');}};
  assert.equal(await deliverTestConfirmation({store,id:booking.id,mailer}),'needs_attention');
  assert.equal(await deliverTestConfirmation({store,id:booking.id,mailer}),'already_handled_or_not_ready');
  assert.equal(sendCount,1);assert.equal(queue,'needs_attention');assert.equal(booking.status,'confirmed');
});
