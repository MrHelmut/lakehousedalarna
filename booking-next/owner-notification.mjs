// Separate owner notification worker. Test only: fixed owner inbox, no guest
// destination, no card/Stripe key, no ability to change booking state.
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(id);
const emailOk=e=>typeof e==='string'&&e.length<=254&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(e);
const synthetic=b=>/^SYNTHETIC\b/.test(b?.guest?.name||'')&&b?.guest?.email?.endsWith('@example.invalid');
const ready=(b,now)=>synthetic(b)&&b.status==='pending_review'&&Number.isInteger(b.deposit)&&b.deposit>0&&
  Number.isInteger(b.total)&&b.deposit===Math.round(b.total/4)&&Number.isFinite(b.expiresAt)&&b.expiresAt>now;
export function makeOwnerReviewTestMailer({key,ownerInbox,fetcher=fetch,now=()=>Date.now()}){
  if(!/^re_[a-zA-Z0-9_-]{10,}$/.test(key||'')||!emailOk(ownerInbox))throw Error('Explicit test mail configuration required');
  return async booking=>{
    if(!validId(booking?.id)||!ready(booking,now()))throw Error('Only active fictional review requests may send test mail');
    const money=n=>new Intl.NumberFormat('sv-SE',{style:'currency',currency:'SEK'}).format(n/100);
    const deadline=new Intl.DateTimeFormat('sv-SE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Stockholm'}).format(new Date(booking.expiresAt));
    const text=['TEST - ingen riktig bokning eller kortbetalning.',
      'En fiktiv bokningsf\u00f6rfr\u00e5gan v\u00e4ntar p\u00e5 ditt godk\u00e4nnande.',
      'Ankomst: '+booking.arrival,'Avresa: '+booking.departure,'G\u00e4ster: '+booking.guests,
      'Totalpris: '+money(booking.total),'Reserverad handpenning: '+money(booking.deposit),
      'Sista godk\u00e4nnandetid: '+deadline+' (svensk tid)',
      '\u00d6ppna din \u00e4garportal, kontrollera Airbnb och godk\u00e4nn eller neka.',
      'Detta mejl kan aldrig i sig godk\u00e4nna eller debitera en bokning.'].join('\n');
    const response=await fetcher('https://api.resend.com/emails',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'booking-next-test-owner-review/'+booking.id},
      body:JSON.stringify({from:'Lake House Dalarna <booking@lakehousedalarna.com>',to:[ownerInbox],subject:'TEST - Ny bokningsf\u00f6rfr\u00e5gan att granska',text})
    });
    if(!response.ok)throw Error('Owner notification not accepted');
    const b=await response.json();
    if(!validId(b.id))throw Error('Provider response unverified');
    return {accepted:true,messageId:b.id};
  };
}
// Scheduler/worker callers cannot supply recipients, amounts, or booking IDs.
// The storage adapter atomically claims individual queued events.
export function makeOwnerReviewTestWorker({store,mailer,now=()=>Date.now()}){
  if(!store||typeof mailer!=='function')throw Error('Test worker dependencies required');
  return async({method,path,raw=Buffer.alloc(0)})=>{
    if(method!=='POST'||path!=='/notify-owner')return {status:404,body:{error:'Not found'}};
    if(raw.length>64)return {status:413,body:{error:'Request too large'}};
    try{const x=JSON.parse(raw.toString('utf8')||'{}');if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length)throw Error();}
    catch{return {status:400,body:{error:'Empty object required'}};}
    let examined=0,sent=0,requiresAttention=0;
    try{
      // Bounded batches; queued events belonging to expired/rejected/confirmed
      // requests are skipped by the claim operation, not sent stale reminders.
      const ids=await store.queuedOwnerReviewIds(10);
      for(const id of ids){
        if(!validId(id)){requiresAttention++;continue;}
        let b;
        try{b=await store.claimOwnerReview(id,now());if(!b)continue;examined++;
          if(!ready(b,now())){await store.finishOwnerReview(id,'skipped');continue;}
          const result=await mailer(b);
          if(result?.accepted!==true||!validId(result.messageId))throw Error('Unverified acceptance');
          await store.finishOwnerReview(id,'sent',result.messageId);sent++;
        }catch{
          requiresAttention++;
          if(b)try{await store.finishOwnerReview(id,'needs_attention');}catch{}
        }
      }
    }catch{requiresAttention++;}
    return {status:requiresAttention?503:200,body:{testOnly:true,examined,sent,requiresAttention}};
  };
}

