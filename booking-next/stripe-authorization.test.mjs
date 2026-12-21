import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizationWindow,checkoutMethods} from './stripe-authorization.mjs';
import {StripeSandbox} from './stripe-sandbox.mjs';
const created=1797843600;
function authorization(method){return {id:'pi_Synthetic',status:'requires_capture',currency:'sek',amount:2500,amount_received:0,amount_capturable:2500,capture_method:'manual',livemode:false,latest_charge:{created,captured:false,amount:2500,currency:'sek',payment_intent:'pi_Synthetic',livemode:false,payment_method_details:{type:method,[method]:method==='card'?{capture_before:created+7*86400}:{}}}};}
test('only explicit methods and documented authorization fields are accepted',()=>{
 assert.deepEqual(checkoutMethods(['card','klarna','paypal']),{'payment_method_types[0]':'card','payment_method_types[1]':'klarna','payment_method_types[2]':'paypal'});
 for(const methods of [[],['card','card'],['swish'],['klarna','ideal'],null])assert.throws(()=>checkoutMethods(methods));
 assert.equal(authorizationWindow(authorization('card'),['card']).captureBefore,(created+7*86400)*1000);
 for(const method of ['klarna','paypal']){
  assert.throws(()=>authorizationWindow(authorization(method),['card']));
  assert.deepEqual(authorizationWindow(authorization(method),[method]),{method,authorizedAt:created*1000,captureBefore:(created+2*86400)*1000});
 }
});
test('partial, already captured, missing, mismatched and malformed authorizations fail closed',()=>{
 const base=authorization('paypal');
 for(const patch of [{amount_received:1},{amount_capturable:2499},{latest_charge:'ch_Unexpanded'},{capture_method:'automatic'},{latest_charge:{...base.latest_charge,payment_intent:'pi_Other'}},{latest_charge:{...base.latest_charge,captured:true}},{latest_charge:{...base.latest_charge,created:NaN}},{latest_charge:{...base.latest_charge,livemode:true}}])assert.throws(()=>authorizationWindow({...base,...patch},['paypal']));
 const card=authorization('card');delete card.latest_charge.payment_method_details.card.capture_before;assert.throws(()=>authorizationWindow(card,['card']));
});
test('sandbox Checkout opt-in never changes manual capture or the deposit amount',async()=>{
 for(const method of ['klarna','paypal']){
  const stripe=new StripeSandbox({key:'sk_test_Fictional',accountId:'acct_Fictional',successUrl:'https://staging.invalid/ok',cancelUrl:'https://staging.invalid/cancel',methods:[method],fetcher:async(url,o)=>({ok:true,json:async()=>{
   if(url.endsWith('/account'))return {id:'acct_Fictional'};
   assert.equal(o.body.get('payment_method_types[0]'),method);assert.equal(o.body.get('payment_method_types[1]'),null);assert.equal(o.body.get('payment_intent_data[capture_method]'),'manual');assert.equal(o.body.get('line_items[0][price_data][unit_amount]'),'2500');return {id:'cs_test_Fictional',livemode:false};
  }})});
  await stripe.create({id:'Synthetic',deposit:2500,guest:{email:'test@example.invalid'},checkoutExpiresAt:Date.now()+35*60000});
  assert.equal(stripe.normalize(authorization(method)).amountCapturable,2500);
 }
});
