import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { makePreview } from './preview.mjs';
import { makeHandler } from './http-api.mjs';
test('in-process API: guest quote, signed checkout, owner-only approval, exact capture, confirmation queue',async()=>{
  const {flow,store,stripe}=await makePreview();
  const secret='whsec_synthetic';
  const api=makeHandler({flow,store,ownerAuth:async h=>h.authorization==='Bearer synthetic'?{role:'owner',uid:'fake-owner'}:null,
    guestGuard:async h=>h['x-test-appcheck']==='ok',webhookSecret:secret});
  const call=(path,data={},owner=false,verified=true)=>api({method:'POST',path,
    headers:{...(owner?{authorization:'Bearer synthetic'}:{}),...(verified?{'x-test-appcheck':'ok'}:{})},raw:Buffer.from(JSON.stringify(data))});
  const data={arrival:'2027-01-07',departure:'2027-01-10',adults:4,children:0,name:'Synthetic',email:'guest@example.invalid',phone:'+4600000',country:'SE',message:'test',termsAccepted:true,language:'sv'};
  assert.equal((await call('/quote',data,false,false)).status,403);
  const {body:q}=await call('/quote',data);
  const start=await call('/start',{...data,termsVersion:q.termsVersion,expectedTotal:q.total,expectedDeposit:q.deposit});
  assert.equal(start.status,200);const id=start.body.id,session='cs_test_'+id;
  assert.equal((await call('/owner/requests')).status,403);
  assert.equal((await call('/owner/approve',{id,airbnbChecked:true},true)).status,409);
  await stripe.authorize(session);
  const raw=Buffer.from(JSON.stringify({livemode:false,type:'checkout.session.completed',data:{object:{id:session,metadata:{booking_id:id}}}}));
  const t=Math.floor(Date.now()/1000),signature='t='+t+',v1='+createHmac('sha256',secret).update(t+'.').update(raw).digest('hex');
  const hook=()=>api({method:'POST',path:'/stripe/webhook',headers:{'stripe-signature':signature},raw});
  assert.equal((await hook()).status,200);assert.equal(stripe.captures,0);
  assert.equal((await call('/owner/approve',{id,airbnbChecked:false},true)).status,403);
  assert.equal((await call('/owner/approve',{id,airbnbChecked:true},true)).body.status,'confirmed');
  assert.equal((await hook()).status,200);
  assert.equal(stripe.captures,1);assert.equal(store.data.get(id).paymentSchedule[1].amount,q.balance);
  assert(store.outbox.has(id+':guest_confirmed'));
  assert.equal(store.outbox.size,2);
});
