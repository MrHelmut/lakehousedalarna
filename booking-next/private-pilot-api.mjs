import { randomUUID,timingSafeEqual } from 'node:crypto';
import { makeHandler } from './http-api.mjs';
import { verifyWebhook } from './stripe-sandbox.mjs';
import { deliverTestConfirmation } from './resend-mail.mjs';

const reply=(status,body)=>({status,body});
const testId=v=>typeof v==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(v);
export function privatePilotAuthorized(headers,expected){
  const provided=headers['x-booking-pilot-token'];
  if(typeof expected!=='string'||!/^[a-f0-9]{64}$/.test(expected)||typeof provided!=='string'||!/^[a-f0-9]{64}$/.test(provided))return false;
  return timingSafeEqual(Buffer.from(provided),Buffer.from(expected));
}
const owner={uid:'SYNTHETIC-PRIVATE-PILOT-OWNER',role:'owner'};

// Cloud Run IAM is the outer boundary. This separate server-to-server secret
// is defense in depth; no access token or secret is ever sent to the browser.
export function makePrivatePilot({flow,store,pilotToken,guard,mailer}){
  const api=makeHandler({flow,store,ownerAuth:async()=>owner,guestGuard:async()=>true,webhookSecret:'unused-private-pilot'});
  const allowed=new Set(['/quote','/start','/owner/requests','/owner/approve','/owner/decline','/owner/reconcile','/owner/mail-status','/owner/send-test-confirmation']);
  return async({method,path,headers={},raw=Buffer.from('')})=>{
    if(!privatePilotAuthorized(headers,pilotToken))return reply(403,{error:'Private test access required'});
    if(method==='GET'&&path==='/health')return reply(200,{testOnly:true,database:'booking-next-test'});
    if(method!=='POST'||!allowed.has(path))return reply(404,{error:'Not found'});
    if(raw.length>32768)return reply(413,{error:'Request too large'});
    try{
      if(!(await guard()))return reply(429,{error:'Test limit reached'});
      const input=JSON.parse(raw.toString('utf8')||'{}');
      if(path==='/start'){
        // Never accept actual visitor information from the pilot UI.
        const label=randomUUID().slice(0,8);
        raw=Buffer.from(JSON.stringify({...input,name:'SYNTHETIC '+label,email:'pilot-'+label+'@example.invalid',phone:'+46000000',country:'SE',message:'Synthetic private pilot only'}));
      }
      if(path==='/owner/mail-status')return reply(200,{status:await store.confirmationStatus(input.id)});
      if(path==='/owner/send-test-confirmation'){
        if(!mailer)return reply(503,{error:'Test email is not configured'});
        if(!testId(input.id))return reply(400,{error:'Invalid test ID'});
        return reply(200,{mail:await deliverTestConfirmation({store,id:input.id,mailer})});
      }
      const out=await api({method,path,headers,raw});
      if(path==='/owner/approve'&&out.status===200&&out.body.status==='confirmed'){
        let mail='queued';
        if(mailer)try{mail=await deliverTestConfirmation({store,id:input.id,mailer});}catch{mail='needs_attention';}
        return reply(200,{...out.body,mail});
      }
      return out;
    }catch(error){return reply(error instanceof SyntaxError?400:503,{error:'Test operation not verified'});}
  };
}

// The only route intended to be reachable by Stripe. A signed test event for
// an unrelated Checkout/PaymentIntent in the same Stripe sandbox is ignored.
export function makePilotWebhook({flow,store,webhookSecret,expectedAccount}){
  const recognized=new Set(['checkout.session.completed','checkout.session.expired','payment_intent.succeeded','payment_intent.canceled']);
  return async({method,path,headers={},raw=Buffer.from('')})=>{
    if(method!=='POST'||path!=='/stripe/webhook')return reply(404,{error:'Not found'});
    if(raw.length>131072)return reply(413,{error:'Request too large'});
    let e;
    try{e=verifyWebhook(raw,headers['stripe-signature'],webhookSecret);}catch{return reply(400,{error:'Invalid signature'});}
    if(e.account&&e.account!==expectedAccount)return reply(400,{error:'Wrong test account'});
    if(!recognized.has(e.type))return reply(200,{received:true,ignored:true});
    const obj=e.data?.object,id=obj?.metadata?.booking_id;
    if(!testId(id))return reply(200,{received:true,ignored:true});
    try{
      const record=await store.transaction(tx=>tx.get(id));
      if(!record||!record.guest.email.endsWith('@example.invalid'))return reply(200,{received:true,ignored:true});
      if(e.type.startsWith('checkout.session.')&&record.sessionId!==obj.id)return reply(200,{received:true,ignored:true});
      if(e.type.startsWith('payment_intent.')&&record.paymentId!==obj.id)return reply(200,{received:true,ignored:true});
      if(e.type==='checkout.session.completed')await flow.checkoutCompleted(id,obj.id);
      else if((await flow.reconcile()).includes(id))return reply(503,{error:'Test reconciliation pending'});
      return reply(200,{received:true});
    }catch{return reply(503,{error:'Test webhook not yet reconciled'});}
  };
}
