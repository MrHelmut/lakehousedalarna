import { bookingConfirmation } from './confirmation.mjs';

const addressOk=v=>typeof v==='string'&&/^[^\s@,;<>\r\n]+@[^\s@,;<>\r\n]+\.[^\s@,;<>\r\n]+$/.test(v)&&v.length<=254;
const safeBookingId=id=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(id);

// Test-only adapter: fixed HTTPS endpoint and recipient, synthetic data only.
// Use a sending-only Resend key restricted to the verified sending domain.
export function makeResendTestMailer({key,from='booking@lakehousedalarna.com',testRecipient,replyTo,fetchImpl=fetch}){
  if(typeof key!=='string'||!/^re_[a-zA-Z0-9_-]{10,}$/.test(key)||from!=='booking@lakehousedalarna.com'||!addressOk(testRecipient)||!addressOk(replyTo))throw Error('Explicit Resend test configuration required');
  return {
    async send(booking){
      if(!safeBookingId(booking.id)||!booking.guest?.email?.endsWith('@example.invalid')||!/^SYNTHETIC\b/.test(booking.guest?.name||''))throw Error('Only synthetic test bookings may send mail');
      const generated=bookingConfirmation(booking);
      const result=await fetchImpl('https://api.resend.com/emails',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
        headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'booking-next-test-confirmation/'+booking.id},
        body:JSON.stringify({from:'Lake House Dalarna <'+from+'>',to:[testRecipient],reply_to:replyTo,subject:'TEST - '+generated.subject,text:'TEST ONLY - no real booking or payment.\n\n'+generated.text})
      });
      if(!result.ok)throw Error('Resend did not accept confirmation');
      const body=await result.json();
      if(typeof body.id!=='string'||!/^[a-zA-Z0-9-]{1,100}$/.test(body.id))throw Error('Resend acceptance not verified');
      return {accepted:true,messageId:body.id};
    }
  };
}

// Claim one durable outbox event before submitting; Resend's idempotency key
// provides additional duplicate protection. An ambiguous result needs review.
// A provider acceptance is NOT proof of actual inbox delivery.
export async function deliverTestConfirmation({store,id,mailer}){
  if(!safeBookingId(id))throw Error('Invalid booking id');
  const booking=await store.claimConfirmation(id);
  if(!booking)return 'already_handled_or_not_ready';
  try{
    const sent=await mailer.send(booking);
    if(sent.accepted!==true)throw Error('Not accepted');
    await store.finishConfirmation(id,'sent',sent.messageId);
    return 'sent';
  }catch{
    await store.finishConfirmation(id,'needs_attention');
    return 'needs_attention';
  }
}
