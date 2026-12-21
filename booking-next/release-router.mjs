// Same-origin allowlist, explicit public routes and no caching or credentialed CORS.
// The timer and mail worker are intentionally not reachable through this router.
import {makeGuestCheckoutApi} from './guest-checkout-api.mjs';
import {makeOwnerReviewApi} from './owner-review-api.mjs';
const origins=new Set(['https://lakehousedalarna.com','https://www.lakehousedalarna.com']);
const guestPaths=new Set(['/quote','/start']);
const ownerPaths=new Set(['/owner/requests','/owner/approve','/owner/decline']);
const jsonType=h=>typeof h==='string'&&h.split(';')[0].trim().toLowerCase()==='application/json';
const headersFor=(origin,path)=>({
  'Cache-Control':'no-store, private','Pragma':'no-cache','X-Content-Type-Options':'nosniff',
  'Content-Type':'application/json; charset=utf-8','Vary':'Origin',
  ...(origins.has(origin)?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
   'Access-Control-Allow-Headers':guestPaths.has(path)?'Content-Type, X-Firebase-AppCheck':'Content-Type, Authorization',
   'Access-Control-Max-Age':'300'}:{})
});
export function makeReleaseRouter({flow,store,appCheck,expectedAppId,quota,ownerAuth,ownerGuard,mode,verifyWebhook,deliverConfirmation}){
 if(!['test','live'].includes(mode)||flow?.mode!==mode||typeof verifyWebhook!=='function')throw Error('Explicit release router dependencies required');
 const guests=makeGuestCheckoutApi({flow,appCheck,expectedAppId,quota,mode});
 const owner=makeOwnerReviewApi({flow,store,ownerAuth,ownerGuard,deliverConfirmation});
 return async({method,path,headers={},raw=Buffer.alloc(0)})=>{
  const browserRoute=guestPaths.has(path)||ownerPaths.has(path),origin=headers.origin;
  const respond=(status,body)=>({status,body,headers:headersFor(browserRoute?origin:undefined,path)});
  if(!Buffer.isBuffer(raw))return respond(400,{error:'Raw body required'});
  if(browserRoute){
   if(!origins.has(origin))return respond(403,{error:'Origin not permitted'});
   if(method==='OPTIONS'){
    if(headers['access-control-request-method']!=='POST')return respond(405,{error:'Method not allowed'});
    const allowed=guestPaths.has(path)?['content-type','x-firebase-appcheck']:['content-type','authorization'];
    const h=String(headers['access-control-request-headers']||'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean);
    if(h.some(x=>!allowed.includes(x)))return respond(403,{error:'Header not permitted'});
    return respond(204,null);
   }
   if(method!=='POST')return respond(405,{error:'Method not allowed'});
   if(!jsonType(headers['content-type']))return respond(415,{error:'JSON required'});
   if(raw.length>(guestPaths.has(path)?8192:1024))return respond(413,{error:'Request too large'});
   try{const r=await (guestPaths.has(path)?guests:owner)({method,path,headers,raw});return respond(r.status,r.body);}
   catch{return respond(503,{error:'Secure reservation temporarily unavailable; use ordinary enquiry'});}
  }
  if(path==='/stripe/webhook'){
   if(method!=='POST')return respond(405,{error:'Method not allowed'});
   if(!jsonType(headers['content-type'])||raw.length>65536)return respond(400,{error:'Invalid event'});
   let event;
   try{event=verifyWebhook(raw,headers['stripe-signature']);}catch{return respond(400,{error:'Event not verified'});}
   // Verified unrelated Stripe payment links are acknowledged and ignored.
   if(!event)return respond(200,{received:true});
   try{
    const r=await store.transaction(tx=>tx.get(event.bookingId));
    if(!r)return respond(200,{received:true});
    if(event.sessionId&&r.sessionId!==event.sessionId||event.paymentId&&r.paymentId!==event.paymentId)return respond(409,{error:'Event not matched'});
    if(event.type==='checkout.session.completed')await flow.checkoutCompleted(r.id,event.sessionId);
    else if(['checkout.session.expired','payment_intent.succeeded','payment_intent.canceled'].includes(event.type))await flow.reconcileOne(r.id);
    return respond(200,{received:true});
   }catch{return respond(503,{error:'Event not processed; retry'});}
  }
  return respond(404,{error:'Not found'});
 };
}
// Express/Functions wrapper: never re-serialize parsed JSON for Stripe signatures.
export const httpAdapter=router=>async(req,res)=>{
 const path=req.path;
 let result;
 try{result=await router({method:req.method,path,headers:req.headers,raw:req.rawBody??(req.method==='OPTIONS'?Buffer.alloc(0):null)});}
 catch{result={status:503,body:{error:'Unavailable'},headers:{'Cache-Control':'no-store'}};}
 for(const [k,v] of Object.entries(result.headers))res.set(k,v);
 if(result.status===204)return res.status(204).end();
 return res.status(result.status).json(result.body);
};
