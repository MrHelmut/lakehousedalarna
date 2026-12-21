import { createHmac, timingSafeEqual } from 'node:crypto';
import { checkoutMethods, authorizationWindow } from './stripe-authorization.mjs';

// Strictly test-mode only. Never accept or log card data, secret keys or webhook bodies.
export class StripeSandbox {
  constructor({key,accountId,successUrl,cancelUrl,fetcher=fetch,methods=['card']}) {
    if(!/^sk_test_/.test(key||'')||!/^acct_[A-Za-z0-9]+$/.test(accountId||'')) throw Error('A Stripe test key and expected account ID are required');
    for(const url of [successUrl,cancelUrl])if(!/^https:\/\//.test(url))throw Error('Use HTTPS staging callback URLs');
    checkoutMethods(methods);
    Object.assign(this,{key,accountId,successUrl,cancelUrl,fetcher,methods:Object.freeze([...methods])});
  }
  async request(path,fields,idempotencyKey) {
    const headers={Authorization:'Bearer '+this.key,'Stripe-Version':'2025-02-24.acacia'};
    if(fields)headers['Content-Type']='application/x-www-form-urlencoded';
    if(idempotencyKey)headers['Idempotency-Key']=idempotencyKey;
    const response=await this.fetcher('https://api.stripe.com/v1/'+path,{method:fields?'POST':'GET',headers,body:fields?new URLSearchParams(fields):undefined,signal:AbortSignal.timeout(20000)});
    const result=await response.json();
    if(!response.ok||result.livemode===true){
      // Only safe machine-readable diagnostics. Never print a Stripe message,
      // headers, response body, API key, card data or checkout session details.
      const safe=v=>typeof v==='string'&&/^[a-z0-9_]{1,60}$/.test(v)?v:'unknown';
      throw Error('Stripe sandbox operation failed (HTTP '+response.status+', type '+safe(result.error?.type)+', code '+safe(result.error?.code)+')');
    }
    return result;
  }
  async verifyAccount() {
    const a=await this.request('account');
    if(a.id!==this.accountId)throw Error('Wrong Stripe account');
  }
  async create(r) {
    await this.verifyAccount();
    return this.request('checkout/sessions',{
      mode:'payment',...checkoutMethods(this.methods),
      'line_items[0][price_data][currency]':'sek',
      'line_items[0][price_data][unit_amount]':String(r.deposit),
      'line_items[0][price_data][product_data][name]':'Lake House Dalarna — booking deposit (25%)',
      'line_items[0][quantity]':'1',
      'payment_intent_data[capture_method]':'manual',
      'payment_intent_data[metadata][booking_id]':r.id,
      'metadata[booking_id]':r.id,client_reference_id:r.id,
      customer_email:r.guest.email,expires_at:String(Math.floor(r.checkoutExpiresAt/1000)),
      success_url:this.successUrl+'?session_id={CHECKOUT_SESSION_ID}',cancel_url:this.cancelUrl
    },'checkout-'+r.id);
  }
  async sessionStatus(id) { return this.request('checkout/sessions/'+encodeURIComponent(id)); }
  async retrieveSession(id) {
    const session=await this.sessionStatus(id);
    if(session.status!=='complete'||session.livemode!==false||!session.payment_intent)throw Error('Checkout is incomplete');
    const p=await this.retrievePayment(session.payment_intent);
    if(p.bookingId!==session.metadata?.booking_id)throw Error('Checkout metadata mismatch');
    return p;
  }
  async retrievePayment(id) {
    return this.normalize(await this.request('payment_intents/'+encodeURIComponent(id)+'?expand%5B%5D=latest_charge'));
  }
  normalize(obj) {
    return {id:obj.id,bookingId:obj.metadata?.booking_id,status:obj.status,currency:obj.currency,
      amount:obj.amount,amountReceived:obj.amount_received,amountCapturable:obj.amount_capturable,captureMethod:obj.capture_method,
      ...authorizationWindow(obj,this.methods),livemode:obj.livemode};
  }
  async capture(id,amount,key) {
    await this.verifyAccount();
    const p=await this.request('payment_intents/'+encodeURIComponent(id)+'/capture',{amount_to_capture:String(amount)},key);
    return this.normalize(p);
  }
  async cancel(id,key) {
    await this.verifyAccount();
    return this.normalize(await this.request('payment_intents/'+encodeURIComponent(id)+'/cancel',{cancellation_reason:'requested_by_customer'},key));
  }
}

export function verifyWebhook(raw,header,secret,now=Date.now()) {
  if(!Buffer.isBuffer(raw)||!secret||!header)throw Error('Webhook signature required');
  const parts=header.split(',').map(p=>p.split('='));
  const timestamp=parts.find(([k])=>k==='t')?.[1];
  if(!/^\d+$/.test(timestamp||'')||Math.abs(now/1000-Number(timestamp))>300)throw Error('Stale webhook');
  const expected=createHmac('sha256',secret).update(timestamp+'.').update(raw).digest();
  if(!parts.filter(([k])=>k==='v1').some(([,v])=>/^[a-f0-9]{64}$/i.test(v||'')&&timingSafeEqual(expected,Buffer.from(v,'hex'))))throw Error('Bad webhook signature');
  const event=JSON.parse(raw.toString('utf8'));
  if(event.livemode!==false)throw Error('Live events are forbidden in staging');
  return event;
}

// Deterministic fake Stripe; cannot authorize or charge a real card.
export class FakeStripe {
  constructor(now=()=>Date.now()) {this.now=now;this.sessions=new Map();this.payments=new Map();this.captures=0;this.cancels=0;}
  async create(r) {
    const id='cs_test_'+r.id,paymentId='pi_test_'+r.id;
    this.sessions.set(id,{id,status:'open',paymentId,expiresAt:r.checkoutExpiresAt});
    this.payments.set(paymentId,{id:paymentId,bookingId:r.id,status:'requires_payment_method',currency:'sek',amount:r.deposit,amountReceived:0,captureMethod:'manual',livemode:false});
    return {id,url:'/mock-checkout?session='+id};
  }
  async authorize(id) {
    const session=this.sessions.get(id);
    if(!session||session.status!=='open'||session.expiresAt<=this.now())throw Error('Checkout unavailable');
    session.status='complete';
    const p=this.payments.get(session.paymentId);p.status='requires_capture';p.amountCapturable=p.amount;p.captureBefore=this.now()+7*86400000;p.authorizedAt=this.now();
    return structuredClone(p);
  }
  async sessionStatus(id) {
    const s=this.sessions.get(id);if(!s)throw Error('Unknown session');
    if(s.status==='open'&&s.expiresAt<=this.now())s.status='expired';
    return structuredClone(s);
  }
  async retrieveSession(id) {const s=await this.sessionStatus(id);if(s.status!=='complete')throw Error('Incomplete session');return this.retrievePayment(s.paymentId);}
  async retrievePayment(id) {const p=this.payments.get(id);if(!p)throw Error('Unknown payment');return structuredClone(p);}
  async capture(id,amount) {const p=this.payments.get(id);if(p.status!=='requires_capture'||p.captureBefore<=this.now()||p.amount!==amount)throw Error('Not capturable');p.status='succeeded';p.amountReceived=amount;this.captures++;return structuredClone(p);}
  async cancel(id) {const p=this.payments.get(id);if(p.status!=='requires_capture')throw Error('Not cancellable');p.status='canceled';this.cancels++;return structuredClone(p);}
}
