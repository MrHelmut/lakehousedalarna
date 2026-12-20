import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { makePreview } from './preview.mjs';
import { makePrivatePilot,makePilotWebhook } from './private-pilot-api.mjs';

test('private pilot rejects unauthorized requests, overwrites real-looking input, and only captures after signed authorization and owner approval',async()=>{
  const {flow,store,stripe}=await makePreview();
  const token='a'.repeat(64), secret='synthetic_webhook_key';
  const api=makePrivatePilot({flow,store,pilotToken:token,guard:async()=>true});
  const call=(path,data={},key=token)=>api({method:'POST',path,headers:{'x-booking-pilot-token':key},raw:Buffer.from(JSON.stringify(data))});
  const data={arrival:'2027-01-07',departure:'2027-01-10',adults:4,children:0,name:'Untrusted Guest',email:'not-a-test@outside.invalid',phone:'+4600000',country:'SE',message:'untrusted',termsAccepted:true,language:'sv'};
  assert.equal((await call('/quote',data,'invalid')).status,403);
  assert.equal((await call('/owner/requests',{},'b'.repeat(64))).status,403);
  const {body:q}=await call('/quote',data);
  const start=await call('/start',{...data,termsVersion:q.termsVersion,expectedTotal:q.total,expectedDeposit:q.deposit});
  assert.equal(start.status,200);const id=start.body.id,session='cs_test_'+id;
  const record=store.data.get(id);assert.match(record.guest.name,/^SYNTHETIC /);assert.match(record.guest.email,/@example\.invalid$/);assert.notEqual(record.guest.email,data.email);
  assert.equal((await call('/owner/approve',{id,airbnbChecked:true})).status,409);
  await stripe.authorize(session);
  const signed=(object,account='acct_test',live=false)=>{
    const raw=Buffer.from(JSON.stringify({livemode:live,account,type:'checkout.session.completed',data:{object}}));
    const t=Math.floor(Date.now()/1000),signature='t='+t+',v1='+createHmac('sha256',secret).update(t+'.').update(raw).digest('hex');
    return {method:'POST',path:'/stripe/webhook',headers:{'stripe-signature':signature},raw};
  };
  const hook=makePilotWebhook({flow,store,webhookSecret:secret,expectedAccount:'acct_test'});
  assert.equal((await hook(signed({id:session,metadata:{booking_id:id}},'wrong'))).status,400);
  assert.equal((await hook(signed({id:'cs_test_other',metadata:{booking_id:id}}))).body.ignored,true);
  assert.equal((await hook(signed({id:session,metadata:{booking_id:id}},'acct_test',true))).status,400);
  assert.equal((await hook(signed({id:session,metadata:{booking_id:id}}))).status,200);
  assert.equal(stripe.captures,0);
  const approved=await call('/owner/approve',{id,airbnbChecked:true});assert.equal(approved.body.status,'confirmed');assert.equal(approved.body.mail,'queued');
  assert.equal((await call('/owner/approve',{id,airbnbChecked:true})).body.status,'confirmed');assert.equal(stripe.captures,1);
  assert.equal((await hook(signed({id:session,metadata:{booking_id:id}}))).status,200);
  assert(store.outbox.has(id+':guest_confirmed'));
});
