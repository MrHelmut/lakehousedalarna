// Only deployed as a dedicated IAM-private, test-database-only function.
// The timer cannot choose a date, target booking, amount, or payment action.
const reply=(status,body)=>({status,body});
const synthetic=r=>/^SYNTHETIC\b/.test(r?.guest?.name||'')&&r?.guest?.email?.endsWith('@example.invalid');

export function makePrivateExpiry({flow,store,now=()=>Date.now()}){
  return async({method,path,raw=Buffer.alloc(0)})=>{
    if(method!=='POST'||path!=='/expire')return reply(404,{error:'Not found'});
    if(raw.length>64)return reply(413,{error:'Request too large'});
    // A scheduler tick carries no authority to alter the clock or select a request.
    try {const input=JSON.parse(raw.toString('utf8')||'{}');if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length)return reply(400,{error:'Empty object required'});}catch{return reply(400,{error:'Invalid JSON'});}
    let examined=0,expired=0,requiresAttention=0;
    try{
      const requests=await store.transaction(tx=>tx.requests());
      for(const r of requests){
        if(!synthetic(r)||!Number.isFinite(r.expiresAt)||r.expiresAt>now())continue;
        if(r.status!=='pending_review'&&!(r.status==='declining'&&r.cancelReason==='expired'))continue;
        examined++;
        try{
          if(r.status==='pending_review'){
            if(await flow.decline(r.id,{role:'owner',uid:'test-expiry'},true)==='expired')expired++;
          }else{
            // Retry an uncertain cancellation only. Never capture, refund, or confirm.
            let p=await flow.stripe.retrievePayment(r.paymentId);flow.verify(r,p);
            if(p.status==='requires_capture'){p=await flow.stripe.cancel(r.paymentId,'cancel-'+r.id);flow.verify(r,p);}
            if(p.status!=='canceled')throw Error('Cancellation not verified');
            if(await flow.finishDeclined(r.id,p)==='expired')expired++;
          }
        }catch{requiresAttention++;}
      }
    }catch{requiresAttention++;}
    return reply(requiresAttention?503:200,{testOnly:true,examined,expired,requiresAttention});
  };
}
