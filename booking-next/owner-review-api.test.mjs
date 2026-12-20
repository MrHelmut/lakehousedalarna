import test from 'node:test';
import assert from 'node:assert/strict';
import {makeVerifiedOwnerAuth} from './owner-auth.mjs';
import {makeOwnerReviewApi} from './owner-review-api.mjs';
import {makePreview} from './preview.mjs';
const project='lake-house-dalarna-cleaning',uid='synthetic-in-test-only',token='Bearer aaa.bbb.ccc';
const now=()=>Date.parse('2026-12-20T20:00:00Z'),sec=Math.floor(now()/1000);
const identity={uid,sub:uid,aud:project,iss:'https://securetoken.google.com/'+project,email_verified:true,auth_time:sec-60,exp:sec+1200};
const account={localId:uid,emailVerified:true,validSince:String(sec-120)};
const member={name:'projects/'+project+'/databases/(default)/documents/members/'+uid,fields:{active:{booleanValue:true},role:{stringValue:'owner'}}};
function authFixture({claims=identity,user=account,m=member,verifyFails=false,accountFails=false,memberFails=false}={}){
  let calls=0;
  const ownerAuth=makeVerifiedOwnerAuth({expectedUid:uid,webApiKey:'AIza'+('x'.repeat(35)),now,
    auth:{verifyIdToken:async t=>{assert.equal(t,'aaa.bbb.ccc');if(verifyFails)throw Error('signature');return claims;}},
    fetcher:async(url,opt)=>{
      calls++;
      assert.equal(opt.redirect,'error');
      if(url.startsWith('https://identitytoolkit.googleapis.com/')){assert.deepEqual(JSON.parse(opt.body),{idToken:'aaa.bbb.ccc'});return {ok:!accountFails,json:async()=>({users:[user]})};}
      assert.equal(url,'https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/members/'+uid);
      assert.equal(opt.headers.Authorization,token);
      return {ok:!memberFails,json:async()=>m};
    }
  });
  return {ownerAuth,calls:()=>calls};
}
test('owner requires verified project token, exact UID, active member and current account',async()=>{
  const f=authFixture();
  assert.deepEqual(await f.ownerAuth({authorization:token}),{uid,role:'owner'});
  assert.equal(f.calls(),2);
  for(const x of [
    {verifyFails:true},{claims:{...identity,uid:'stranger'}},{claims:{...identity,email_verified:false}},
    {claims:{...identity,auth_time:sec-3601}},{claims:{...identity,exp:sec-1}},{claims:{...identity,aud:'wrong-project'}},
    {user:{...account,disabled:true}},{user:{...account,validSince:String(sec)}},{user:{...account,validSince:undefined}},
    {m:{...member,fields:{role:{stringValue:'cleaner'},active:{booleanValue:true}}}},
    {m:{...member,fields:{role:{stringValue:'owner'},active:{booleanValue:false}}}},
    {accountFails:true},{memberFails:true}
  ])assert.equal(await authFixture(x).ownerAuth({authorization:token}),null);
  for(const headers of [{},{authorization:'Bearer invalid'},{authorization:[token]},{authorization:token+'\n'}])assert.equal(await f.ownerAuth(headers),null);
});
test('owner endpoints cannot be reached by guest, payment webhook, spoofed owner, stale or denied login',async()=>{
  const f=authFixture({claims:{...identity,uid:'other'}});
  const calls=[];
  const api=makeOwnerReviewApi({flow:{approve:async()=>calls.push('capture')},store:{transaction:async()=>calls.push('read')},ownerAuth:f.ownerAuth,ownerGuard:async()=>true});
  const call=(path,data,headers={authorization:token})=>api({method:'POST',path,headers,raw:Buffer.from(JSON.stringify(data))});
  assert.equal((await call('/owner/approve',{id:'demo',airbnbChecked:true,role:'owner',uid},{})).status,403);
  assert.equal((await call('/owner/requests',{})).status,403);
  assert.equal((await call('/owner/approve',{id:'demo',airbnbChecked:true})).status,403);
  assert.equal((await call('/stripe/webhook',{})).status,404);
  assert.equal((await call('/start',{})).status,404);
  assert.deepEqual(calls,[]);
});
test('only an authorized owner with explicit current calendar check can capture once; status output omits payment IDs',async()=>{
  const {flow,store,stripe}=await makePreview();
  const q=await flow.quote({arrival:'2027-01-07',departure:'2027-01-10',adults:2,children:0});
  const r=await flow.start({...q,name:'SYNTHETIC Owner API',email:'synthetic@example.invalid',phone:'+4600000',country:'SE',message:'test',language:'sv',termsAccepted:true,expectedTotal:q.total,expectedDeposit:q.deposit});
  const session='cs_test_'+r.id;await stripe.authorize(session);await flow.checkoutCompleted(r.id,session);
  let confirmed=0;
  const api=makeOwnerReviewApi({flow,store,ownerAuth:authFixture().ownerAuth,ownerGuard:async()=>true,deliverConfirmation:async()=>{confirmed++;return 'sent';}});
  const call=(path,data)=>api({method:'POST',path,headers:{authorization:token},raw:Buffer.from(JSON.stringify(data))});
  const list=await call('/owner/requests',{});
  assert.equal(list.status,200);assert.equal(list.body[0].status,'pending_review');
  assert.equal('paymentId' in list.body[0],false);assert.equal('sessionId' in list.body[0],false);
  assert.equal((await call('/owner/approve',{id:r.id,airbnbChecked:false})).status,400);
  assert.equal((await call('/owner/approve',{id:r.id,airbnbChecked:true,amount:1})).status,400);
  assert.equal(stripe.captures,0);
  assert.deepEqual((await call('/owner/approve',{id:r.id,airbnbChecked:true})).body,{status:'confirmed',mail:'sent'});
  assert.equal(stripe.captures,1);
  assert.equal((await call('/owner/approve',{id:r.id,airbnbChecked:true})).body.status,'confirmed');
  assert.equal(stripe.captures,1);
  assert.equal(store.data.get(r.id).paid,q.deposit);
  // The actual durable mail outbox, not this mocked callback, suppresses re-send.
  assert.equal(store.outbox.has(r.id+':guest_confirmed'),true);assert.equal(confirmed,2);
});

