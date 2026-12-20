// Framework-neutral owner-only release candidate. Not wired to a live function.
// The guest and Stripe callback APIs are deliberately separate.
const response=(status,body)=>({status,body});
const idOk=id=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(id);
function display(r){
  const {name,email,phone,country,message,language}=r.guest||{};
  return {id:r.id,status:r.status,arrival:r.arrival,departure:r.departure,guests:r.guests,
    adults:r.adults,children:r.children,guest:{name,email,phone,country,message,language},
    total:r.total,deposit:r.deposit,paid:r.paid||0,expiresAt:r.expiresAt,
    paymentSchedule:r.paymentSchedule,termsVersion:r.termsVersion};
}
export function makeOwnerReviewApi({flow,store,ownerAuth,ownerGuard,deliverConfirmation}){
  if(!flow||!store||typeof ownerAuth!=='function'||typeof ownerGuard!=='function')throw Error('Owner-only dependencies required');
  return async({method,path,headers={},raw=Buffer.alloc(0)})=>{
    if(method!=='POST'||!['/owner/requests','/owner/approve','/owner/decline'].includes(path))return response(404,{error:'Not found'});
    if(raw.length>1024)return response(413,{error:'Request too large'});
    let owner;
    try{owner=await ownerAuth(headers);if(owner?.role!=='owner'||!owner.uid)return response(403,{error:'Owner access required'});
      if(!await ownerGuard(owner.uid))return response(429,{error:'Try again later'});
    }catch{return response(503,{error:'Owner verification unavailable'});}
    let input;
    try{input=JSON.parse(raw.toString('utf8')||'{}');if(!input||typeof input!=='object'||Array.isArray(input))throw Error();}
    catch{return response(400,{error:'Invalid request'});}
    try{
      if(path==='/owner/requests'){
        if(Object.keys(input).length)return response(400,{error:'Invalid request'});
        const rows=await store.transaction(tx=>tx.requests());
        return response(200,rows.map(display));
      }
      const approve=path==='/owner/approve';
      const allowed=approve?['id','airbnbChecked']:['id'];
      if(!idOk(input.id)||Object.keys(input).some(k=>!allowed.includes(k))||
          (approve&&input.airbnbChecked!==true))return response(400,{error:'Verify the booking and Airbnb calendar'});
      if(!approve)return response(200,{status:await flow.decline(input.id,owner)});
      const status=await flow.approve(input.id,owner,true);
      let mail='queued';
      if(status==='confirmed'&&deliverConfirmation)try{mail=await deliverConfirmation(input.id);}catch{mail='needs_attention';}
      return response(200,{status,mail});
    }catch(e){return response(e?.name==='BookingError'||typeof e?.code==='string'&&['owner','state','calendar','unavailable','expired','payment','payment_mismatch','unknown'].includes(e.code)?409:503,{error:'Action not verified; refresh status before retrying'});}
  };
}

