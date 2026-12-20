// Only sends one synthetic confirmation to the owner, never a guest.
// Invoke from an authorized terminal using a hidden prompt piped to stdin.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { makeResendTestMailer,deliverTestConfirmation } from './resend-mail.mjs';

const ownerInbox=process.env.BOOKING_TEST_MAIL_TO;
if(!ownerInbox||process.env.BOOKING_TEST_MAIL_MODE!=='synthetic-owner-inbox-only')throw Error('Explicit owner-only test required');
const key=readFileSync(0,'utf8').trim();
const id='resend-smoke-'+randomUUID();
const booking={id,status:'confirmed',paid:250000,deposit:250000,total:1000000,guest:{name:'SYNTHETIC Guest',email:'synthetic@example.invalid',language:'sv'},arrival:'2027-07-12',departure:'2027-07-18',guests:4,paymentSchedule:[{kind:'deposit',amount:250000,paid:true},{kind:'installment',amount:250000,paid:false,dueDate:'2027-04-13'},{kind:'final',amount:500000,paid:false,dueDate:'2027-06-12'}]};
const mailer=makeResendTestMailer({key,testRecipient:ownerInbox,replyTo:ownerInbox});
let state='queued',providerId;
const store={claimConfirmation:async()=>{if(state!=='queued')return null;state='sending';return booking;},finishConfirmation:async(_,s,msg)=>{state=s;providerId=msg;}};
try{
  assert.equal(await deliverTestConfirmation({store,id,mailer}),'sent');
  assert.equal(await deliverTestConfirmation({store,id,mailer}),'already_handled_or_not_ready');
  assert.equal(state,'sent');
  console.log('PASS: synthetic confirmation accepted by Resend; duplicate prevented; provider message ID '+providerId+'. Inbox delivery must be verified separately.');
}catch{console.error('FAIL: synthetic confirmation was not accepted; review the Resend dashboard.');process.exitCode=1;}
