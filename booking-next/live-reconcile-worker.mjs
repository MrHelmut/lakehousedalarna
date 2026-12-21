// Private, scheduled live candidate. It invokes only the reconciliation
// method which never initiates capture. Calls carry no booking ID or clock.
export function makeLiveReconcileWorker({flow,store,now=()=>Date.now()}){
 if(flow?.mode!=='live'||store?.productionScope!==true||typeof flow.reconcileOne!=='function')throw Error('Explicit production reconciler required');
 return async({method,path,raw=Buffer.alloc(0)})=>{
  if(method!=='POST'||path!=='/reconcile')return {status:404,body:{error:'Not found'}};
  try{if(!Buffer.isBuffer(raw)||raw.length>64)throw Error();const x=JSON.parse(raw.toString('utf8'));if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length)throw Error();}catch{return {status:400,body:{error:'Empty object required'}};}
  let examined=0,attention=0,remaining=0;
  try{
   const rows=await store.transaction(tx=>tx.requests());if(!Array.isArray(rows)||rows.length>500)throw Error();
   const t=now(),priority=r=>r.status==='declining'||r.status==='approving'&&r.expiresAt<=t||r.status==='pending_review'&&r.expiresAt<=t?0:r.status==='checkout_open'&&r.checkoutExpiresAt<=t?1:r.status==='approving'?2:r.status==='checkout_open'?3:4;
   const eligible=rows.filter(r=>priority(r)<4).sort((a,b)=>priority(a)-priority(b)||a.createdAt-b.createdAt),batch=eligible.slice(0,6);remaining=eligible.length-batch.length;
   attention=rows.filter(r=>r.status==='needs_attention'||r.status==='creating_checkout'&&r.createdAt<t-120000||r.status==='approving'&&r.expiresAt<t-3600000).length;
   // Keep bounded parallelism and allow individual failures to be retried on
   // the next tick. An uncertain payment remains locked and flagged.
   for(let i=0;i<batch.length;i+=3){const group=batch.slice(i,i+3);const results=await Promise.allSettled(group.map(r=>flow.reconcileOne(r.id)));examined+=group.length;attention+=results.filter(x=>x.status==='rejected').length;}
  }catch{attention++;}
  return {status:attention?503:200,body:{examined,remaining,attention}};
 };
}
