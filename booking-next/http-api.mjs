import { BookingError } from './core.mjs';
import { verifyWebhook } from './stripe-sandbox.mjs';

// Framework-neutral API. Cloud handler must provide durable store, verified owner
// identity, App Check and abuse protection; local fake preview supplies synthetic ones.
export function makeHandler({flow,store,ownerAuth,guestGuard,webhookSecret}) {
  return async ({method,path,headers={},raw=Buffer.from('')})=>{
    const result=(status,body)=>({status,body});
    if(method!=='POST')return result(405,{error:'Method not allowed'});
    if(raw.length>32768)return result(413,{error:'Request too large'});
    try {
      if(path==='/stripe/webhook'){
        const e=verifyWebhook(raw,headers['stripe-signature'],webhookSecret);
        if(e.type==='checkout.session.completed'){
          const s=e.data.object;await flow.checkoutCompleted(s.metadata?.booking_id,s.id);
        }else if(['checkout.session.expired','payment_intent.succeeded','payment_intent.canceled'].includes(e.type))await flow.reconcile();
        return result(200,{received:true});
      }
      const input=JSON.parse(raw.toString('utf8')||'{}');
      if(path.startsWith('/owner/')){
        const owner=await ownerAuth(headers);
        if(owner?.role!=='owner'||!owner.uid)return result(403,{error:'Owner access required'});
        if(path==='/owner/requests')return result(200,await store.transaction(tx=>tx.requests()));
        if(path==='/owner/approve')return result(200,{status:await flow.approve(input.id,owner,input.airbnbChecked)});
        if(path==='/owner/decline')return result(200,{status:await flow.decline(input.id,owner)});
        if(path==='/owner/reconcile')return result(200,{requiresAttention:await flow.reconcile()});
        return result(404,{error:'Not found'});
      }
      if(!await guestGuard(headers,input))return result(403,{error:'Request not verified'});
      if(path==='/quote')return result(200,await flow.quote(input));
      if(path==='/start')return result(200,await flow.start(input));
      return result(404,{error:'Not found'});
    }catch(error){
      if(error instanceof BookingError)return result(error.code==='owner'?403:409,{error:error.code,message:error.message});
      if(error instanceof SyntaxError)return result(400,{error:'Invalid JSON'});
      // No raw Stripe error, personal information or secret in public responses/logs.
      return result(503,{error:'Operation could not be verified; contact the host'});
    }
  };
}
