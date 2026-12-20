import test from 'node:test';
import assert from 'node:assert/strict';
import {makeGuestCheckoutApi} from './guest-checkout-api.mjs';
const app='1:123:web:abc123',origin='https://lakehousedalarna.com',headers={origin,'content-type':'application/json','x-firebase-appcheck':'aaa.bbb.ccc'};
const sel={arrival:'2027-01-07',departure:'2027-01-09',adults:2,children:0};
const input={...sel,name:'SYNTHETIC Guest',email:'guest@example.invalid',phone:'+4600000',country:'SE',message:'test',language:'sv',termsAccepted:true,termsVersion:'test',expectedTotal:100000,expectedDeposit:25000};
function fixture({appId=app,quota=true,verifyFails=false,url='https://checkout.stripe.com/g/pay/cs_test_synthetic#checkout'}={}){
 const calls=[];
 const api=makeGuestCheckoutApi({mode:'test',expectedAppId:app,appCheck:{verifyToken:async()=>{if(verifyFails)throw Error();return {appId};}},
  quota:async path=>{calls.push('quota'+path);return quota;},flow:{quote:async()=>{calls.push('quote');return {total:100000,deposit:25000};},
   start:async()=>{calls.push('start');return {url,id:'private-identifier'};}}});
 const call=(path,data=req=>req,h=headers,method='POST')=>api({method,path,headers:h,raw:Buffer.from(JSON.stringify(data))});
 return {call,calls};
}
test('public guest routes require correct origin and App Check, enforce exact JSON schema; owner path unavailable',async()=>{
 const f=fixture();
 assert.equal((await f.call('/owner/approve',{id:'demo',airbnbChecked:true})).status,404);
 assert.equal((await f.call('/quote',sel,{...headers,origin:'https://evil.example'})).status,403);
 assert.equal((await f.call('/quote',sel,{...headers,'x-firebase-appcheck':'forged'})).status,403);
 assert.equal((await f.call('/start',{...input,role:'owner'})).status,400);
 assert.equal((await f.call('/start',{...input,success_url:'https://evil.example'})).status,400);
 assert.equal((await f.call('/quote',sel,{...headers,'content-type':'text/plain'})).status,415);
 assert.deepEqual(f.calls,[]);
 assert.equal((await fixture({appId:'wrong'}).call('/start',input)).status,403);
 assert.equal((await fixture({verifyFails:true}).call('/start',input)).status,503);
});
test('quota blocks checkout before any access to payment or calendar operations',async()=>{
 const f=fixture({quota:false});
 assert.equal((await f.call('/start',input)).status,429);
 assert.deepEqual(f.calls,['quota/start']);
});
test('checkout URL is Stripe/test only; no booking ID, card data, guest data or owner privileges returned',async()=>{
 const f=fixture();
 assert.equal((await f.call('/quote',sel)).body.total,100000);
 assert.deepEqual((await f.call('/start',input)).body,{url:'https://checkout.stripe.com/g/pay/cs_test_synthetic#checkout'});
 assert.deepEqual(f.calls,['quota/quote','quote','quota/start','start']);
 for(const url of ['https://checkout.stripe.com/g/pay/cs_live_synthetic','https://evil.example/g/pay/cs_test_synthetic','https://checkout.stripe.com/other']){
   assert.equal((await fixture({url}).call('/start',input)).status,503);
 }
});

