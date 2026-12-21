// IAM authenticates the caller of these worker/preflight entry points. Never
// route them through the publicly invokable Stripe/guest HTTP entry point.
const reply=(status,body)=>({status,body,headers:{'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff'}});
export function gatePublicBooking(router,{guestEnabled=false,ownerEnabled=false,quoteEnabled=false,ownerReadEnabled=false}={}){
 return async req=>{
  if((req.path==='/start'&&guestEnabled!==true)||(req.path==='/quote'&&guestEnabled!==true&&quoteEnabled!==true))return reply(503,{error:'Secure reservations unavailable; use ordinary enquiry'});
  if(req.path.startsWith('/owner/')&&ownerEnabled!==true&&!(ownerReadEnabled===true&&req.path==='/owner/requests'))return reply(503,{error:'Owner review temporarily unavailable'});
  return router(req); // signed payment events remain reconcilable during rollback
 };
}
export function makePrivateEndpoint({path,run}){
 return async req=>{
  if(req.method!=='POST'||req.path!==path)return reply(404,{error:'Not found'});
  try{
   if(!Buffer.isBuffer(req.rawBody)||req.rawBody.length>64)throw Error();
   const data=JSON.parse(req.rawBody.toString('utf8'));
   if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length)throw Error();
  }catch{return reply(400,{error:'Empty object required'});}
  try{return await run();}catch{return reply(503,{error:'Private service unavailable'});}
 };
}
