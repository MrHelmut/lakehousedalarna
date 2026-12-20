// Public guest route candidate (not deployed). Use App Check from the exact
// registered web app and a durable server-side transaction-based quota.
// The ordinary inquiry form has its own existing transport and never calls this.
const reply=(status,body)=>({status,body});
const selection=['arrival','departure','adults','children'];
const paymentFields=[...selection,'name','email','phone','country','message','language','termsAccepted','termsVersion','expectedTotal','expectedDeposit'];
const origins=new Set(['https://lakehousedalarna.com','https://www.lakehousedalarna.com']);
const tokenOk=t=>typeof t==='string'&&t.length<8192&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t);
export function makeGuestCheckoutApi({flow,appCheck,expectedAppId,quota,mode}){
  if(!flow||typeof appCheck?.verifyToken!=='function'||typeof quota!=='function'||!/^1:\d+:web:[a-f0-9]+$/i.test(expectedAppId||'')||!['test','live'].includes(mode))throw Error('Explicit checkout security configuration required');
  return async({method,path,headers={},raw=Buffer.alloc(0)})=>{
    if(!['/quote','/start'].includes(path))return reply(404,{error:'Not found'});
    if(!origins.has(headers.origin))return reply(403,{error:'Request not verified'});
    if(method==='OPTIONS')return {...reply(204,null),cors:headers.origin};
    if(method!=='POST')return reply(405,{error:'Method not allowed'});
    if(typeof headers['content-type']!=='string'||headers['content-type'].split(';')[0].trim().toLowerCase()!=='application/json')return reply(415,{error:'JSON required'});
    if(raw.length>8192)return reply(413,{error:'Request too large'});
    const token=headers['x-firebase-appcheck'];
    if(!tokenOk(token))return reply(403,{error:'Request not verified'});
    let input;
    try{
      input=JSON.parse(raw.toString('utf8'));
      if(!input||typeof input!=='object'||Array.isArray(input))throw Error();
      const keys=path==='/quote'?selection:paymentFields;
      if(Object.keys(input).some(k=>!keys.includes(k))||keys.some(k=>!Object.hasOwn(input,k)))throw Error();
    }catch{return reply(400,{error:'Invalid request'});}
    try{
      const claim=await appCheck.verifyToken(token);
      if(claim?.appId!==expectedAppId)return reply(403,{error:'Request not verified'});
      // Quota implementation must reserve atomically before an expensive call,
      // and use the exact server clock and fixed maximum, never client-supplied limits.
      if(!await quota(path))return reply(429,{error:'Secure reservation temporarily unavailable; use ordinary enquiry'});
    }catch{return reply(503,{error:'Secure reservation temporarily unavailable; use ordinary enquiry'});}
    try{
      if(path==='/quote')return reply(200,await flow.quote(input));
      const r=await flow.start(input);
      const url=new URL(r.url);
      if(url.origin!=='https://checkout.stripe.com'||!new RegExp('^/[a-z]/pay/cs_'+mode+'_[A-Za-z0-9]+$').test(url.pathname))throw Error('Unexpected checkout URL');
      return reply(200,{url:url.href});
    }catch(e){return reply(typeof e?.code==='string'&&['dates','guests','calendar','unpriced','unavailable','guest','terms','price_changed'].includes(e.code)?409:503,
      {error:'Secure reservation could not be completed; use ordinary enquiry or contact the host'});}
  };
}

