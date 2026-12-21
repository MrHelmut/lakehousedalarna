import {createHmac,timingSafeEqual} from 'node:crypto';
import {authorizationWindow,checkoutMethods} from './stripe-authorization.mjs';
// Never provisioned or activated by this module. A restricted live key, known
// Stripe account and explicit release flag are required and supplied at runtime.
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const pi=/^pi_[A-Za-z0-9]+$/,session=/^cs_live_[A-Za-z0-9]+$/;
const fail=()=>{throw Error('Production Stripe verification failed');};
const allowedOrigins=new Set(['https://lakehousedalarna.com','https://www.lakehousedalarna.com']);
function callback(url){const u=new URL(url);if(!allowedOrigins.has(u.origin)||u.username||u.password||u.search||u.hash)fail();return u.href;}
export class StripeLiveCandidate {
 constructor({key,accountId,successUrl,cancelUrl,fetcher=fetch,releaseEnabled=false,verifiedMethods=['card']}){
  if(releaseEnabled!==true||!/^rk_live_[A-Za-z0-9]+$/.test(key||'')||!/^acct_[A-Za-z0-9]+$/.test(accountId||''))fail();
  checkoutMethods(verifiedMethods);
  Object.assign(this,{key,accountId,successUrl:callback(successUrl),cancelUrl:callback(cancelUrl),fetcher,mode:'live',methods:Object.freeze([...verifiedMethods])});
 }
 async request(path,fields,idempotencyKey){
  const headers={Authorization:'Bearer '+this.key,'Stripe-Version':'2025-02-24.acacia'};
  if(fields){if(!/^(checkout|capture|cancel)-[a-f0-9-]{36}$/.test(idempotencyKey||''))fail();headers['Content-Type']='application/x-www-form-urlencoded';headers['Idempotency-Key']=idempotencyKey;}
  const r=await this.fetcher('https://api.stripe.com/v1/'+path,{method:fields?'POST':'GET',headers,body:fields?new URLSearchParams(fields):undefined,redirect:'error',signal:AbortSignal.timeout(20000),cache:'no-store'});
  if(!r.ok)fail();const data=await r.json();if(!data||typeof data!=='object'||(path!=='account'&&data.livemode!==true))fail();return data;
 }
 async verifyAccount(){const a=await this.request('account');if(a.id!==this.accountId||a.charges_enabled!==true)fail();}
 async create(r){
  if(!uuid.test(r?.id)||!Number.isSafeInteger(r.deposit)||r.deposit<=0||r.currency!=='sek'||!Number.isFinite(r.checkoutExpiresAt)||r.status!=='creating_checkout')fail();await this.verifyAccount();
  const x=await this.request('checkout/sessions',{mode:'payment',...checkoutMethods(this.methods),'line_items[0][price_data][currency]':'sek','line_items[0][price_data][unit_amount]':String(r.deposit),'line_items[0][price_data][product_data][name]':'Lake House Dalarna - booking deposit (25%)','line_items[0][quantity]':'1','payment_intent_data[capture_method]':'manual','payment_intent_data[metadata][booking_id]':r.id,'metadata[booking_id]':r.id,client_reference_id:r.id,customer_email:r.guest.email,expires_at:String(Math.floor(r.checkoutExpiresAt/1000)),success_url:this.successUrl,cancel_url:this.cancelUrl},'checkout-'+r.id);
  const u=new URL(x.url);if(!session.test(x.id)||u.origin!=='https://checkout.stripe.com'||u.username||u.password||!['/c/pay/'+x.id,'/g/pay/'+x.id].includes(u.pathname))fail();return {id:x.id,url:u.href};
 }
 async sessionStatus(id){if(!session.test(id))fail();const x=await this.request('checkout/sessions/'+encodeURIComponent(id));if(x.id!==id)fail();return x;}
 async retrieveSession(id){const x=await this.sessionStatus(id);if(x.status!=='complete'||!pi.test(x.payment_intent)||!uuid.test(x.metadata?.booking_id)||x.client_reference_id!==x.metadata.booking_id)fail();const p=await this.retrievePayment(x.payment_intent);if(p.bookingId!==x.metadata.booking_id)fail();return p;}
 normalize(x){if(!pi.test(x.id)||!uuid.test(x.metadata?.booking_id)||x.livemode!==true)fail();return {id:x.id,bookingId:x.metadata.booking_id,status:x.status,currency:x.currency,amount:x.amount,amountReceived:x.amount_received,amountCapturable:x.amount_capturable,captureMethod:x.capture_method,...authorizationWindow(x,this.methods),livemode:true};}
 async retrievePayment(id){if(!pi.test(id))fail();const p=this.normalize(await this.request('payment_intents/'+encodeURIComponent(id)+'?expand%5B%5D=latest_charge'));if(p.id!==id)fail();return p;}
 async capture(id,amount,key){if(!pi.test(id)||!Number.isSafeInteger(amount)||amount<=0||!/^capture-[a-f0-9-]{36}$/.test(key))fail();await this.verifyAccount();const before=await this.retrievePayment(id);if(key!=='capture-'+before.bookingId||before.status!=='requires_capture'||before.amount!==amount||before.currency!=='sek'||before.captureMethod!=='manual')fail();const p=this.normalize(await this.request('payment_intents/'+encodeURIComponent(id)+'/capture',{amount_to_capture:String(amount)},key));if(p.id!==id||p.bookingId!==before.bookingId)fail();return p;}
 async cancel(id,key){if(!pi.test(id)||!/^cancel-[a-f0-9-]{36}$/.test(key))fail();await this.verifyAccount();const before=await this.retrievePayment(id);if(key!=='cancel-'+before.bookingId||before.status!=='requires_capture'||before.currency!=='sek'||before.captureMethod!=='manual')fail();const p=this.normalize(await this.request('payment_intents/'+encodeURIComponent(id)+'/cancel',{cancellation_reason:'requested_by_customer'},key));if(p.id!==id||p.bookingId!==before.bookingId)fail();return p;}
}
export function verifyLiveBookingWebhook(raw,header,secret,accountId,now=Date.now()){
 if(!Buffer.isBuffer(raw)||raw.length>65536||!/^whsec_[A-Za-z0-9]+$/.test(secret||'')||typeof header!=='string'||header.length>2048||!/^acct_[A-Za-z0-9]+$/.test(accountId||''))fail();
 const parts=header.split(',').map(p=>p.split('=')),timestamps=parts.filter(([k])=>k==='t');if(timestamps.length!==1||!/^\d+$/.test(timestamps[0][1]||'')||Math.abs(now/1000-Number(timestamps[0][1]))>300)fail();const expected=createHmac('sha256',secret).update(timestamps[0][1]+'.').update(raw).digest();if(!parts.filter(([k])=>k==='v1').some(([,v])=>/^[a-f0-9]{64}$/i.test(v||'')&&timingSafeEqual(expected,Buffer.from(v,'hex'))))fail();
 const e=JSON.parse(raw.toString('utf8'));if(e?.livemode!==true||e.object!=='event'||!/^evt_[A-Za-z0-9]+$/.test(e.id)||e.account&&e.account!==accountId)fail();const o=e.data?.object;if(!uuid.test(o?.metadata?.booking_id))return null; // other existing Stripe payment links are not our bookings
 if(e.type==='checkout.session.completed'||e.type==='checkout.session.expired'){if(!session.test(o.id)||o.client_reference_id!==o.metadata.booking_id||o.livemode!==true)fail();return {type:e.type,bookingId:o.metadata.booking_id,sessionId:o.id};}
 if(['payment_intent.succeeded','payment_intent.canceled'].includes(e.type)){if(!pi.test(o.id)||o.livemode!==true)fail();return {type:e.type,bookingId:o.metadata.booking_id,paymentId:o.id};}return null;
}
