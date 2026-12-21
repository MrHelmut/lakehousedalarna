import {bookingConfirmation} from './confirmation.mjs';
const addressOk=v=>typeof v==='string'&&v.length<=254&&/^[^\s@,;<>\r\n]+@[^\s@,;<>\r\n]+\.[^\s@,;<>\r\n]+$/.test(v)&&!v.toLowerCase().endsWith('@example.invalid');
const idOk=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const notConfirmed={
 sv:['Bokningsf\u00f6rfr\u00e5gan','Hej','Din bokningsf\u00f6rfr\u00e5gan har inte bekr\u00e4ftats.','Din handpenning har inte debiterats av oss. En eventuell reservation hos betaltj\u00e4nsten frig\u00f6rs enligt dess regler.'],
 en:['Booking request','Hello','Your booking request has not been confirmed.','We have not captured your deposit. Any payment-provider hold is released according to its rules.'],
 de:['Buchungsanfrage','Hallo','Ihre Buchungsanfrage wurde nicht best\u00e4tigt.','Wir haben Ihre Anzahlung nicht eingezogen. Eine etwaige Reservierung wird nach den Regeln des Zahlungsanbieters freigegeben.'],
 nl:['Boekingsaanvraag','Hallo','Uw boekingsaanvraag is niet bevestigd.','Wij hebben de aanbetaling niet ge\u00efncasseerd. Een eventuele reservering vervalt volgens de regels van de betaaldienst.'],
 fr:['Demande de r\u00e9servation','Bonjour','Votre demande de r\u00e9servation n\u2019a pas \u00e9t\u00e9 confirm\u00e9e.','Nous n\u2019avons pas encaiss\u00e9 votre acompte. Toute autorisation est lib\u00e9r\u00e9e selon les r\u00e8gles du prestataire de paiement.']
};
function verified(event,b,now){
 if(!idOk(b?.id)||b.id!==event?.id||!Number.isSafeInteger(b.total)||b.total<=0||b.deposit!==Math.round(b.total/4)||!addressOk(b.guest?.email)||!['sv','en','de','nl','fr'].includes(b.guest?.language)||typeof b.guest.name!=='string'||!b.guest.name||!/^\d{4}-\d{2}-\d{2}$/.test(b.arrival)||!/^\d{4}-\d{2}-\d{2}$/.test(b.departure)||!Number.isInteger(b.guests)||b.guests<1||b.guests>6)throw Error('Booking not verified');
 if(event.kind==='owner_review'&&b.status==='pending_review'&&Number.isFinite(b.expiresAt)&&b.expiresAt>now&&b.paymentId&&(b.paid??0)===0)return;
 if(event.kind==='guest_confirmed'&&b.status==='confirmed'&&b.paymentId&&b.paid===b.deposit)return;
 if((event.kind==='guest_rejected'&&b.status==='rejected'||event.kind==='guest_expired'&&b.status==='expired')&&b.paymentId&&(b.paid??0)===0&&b.cancelReason===b.status)return;
 throw Error('Mail event not verified for booking state');
}
export function makeLiveMailCandidate({key,ownerInbox,replyTo,releaseEnabled=false,fetcher=fetch,now=()=>Date.now()}){
 if(releaseEnabled!==true||!/^re_[a-zA-Z0-9_-]{10,}$/.test(key||'')||!addressOk(ownerInbox)||!addressOk(replyTo))throw Error('Explicit live mail configuration required');
 return async(event,b)=>{
  verified(event,b,now());let to,subject,text;
  if(event.kind==='owner_review'){
   to=ownerInbox;subject='Ny bokningsf\u00f6rfr\u00e5gan att granska - Lake House Dalarna';
   const money=n=>new Intl.NumberFormat('sv-SE',{style:'currency',currency:'SEK'}).format(n/100);
   const deadline=new Intl.DateTimeFormat('sv-SE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Stockholm'}).format(new Date(b.expiresAt));
   text=['En bokningsf\u00f6rfr\u00e5gan v\u00e4ntar p\u00e5 ditt godk\u00e4nnande.',b.arrival+' \u2013 '+b.departure,'G\u00e4ster: '+b.guests,'Totalpris: '+money(b.total),'Reserverad handpenning: '+money(b.deposit),'Godk\u00e4nn senast '+deadline+' (svensk tid).','\u00d6ppna den vanliga \u00e4garportalen och kontrollera Airbnb innan du godk\u00e4nner eller nekar.','https://lakehousedalarna.com/stad/'].join('\n');
  }else if(event.kind==='guest_confirmed')({to,subject,text}=bookingConfirmation(b));
  else{const t=notConfirmed[b.guest.language];to=b.guest.email;subject=t[0]+' - Lake House Dalarna';text=[t[1]+' '+b.guest.name+',','',t[2],b.arrival+' \u2013 '+b.departure,t[3],'','Lake House Dalarna'].join('\n');}
  const result=await fetcher('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'booking-next-live/'+event.kind+'/'+b.id},body:JSON.stringify({from:'Lake House Dalarna <booking@lakehousedalarna.com>',to:[to],reply_to:replyTo,subject,text})});
  if(!result.ok)throw Error('Mail not accepted');const msg=await result.json();if(!/^[A-Za-z0-9-]{1,80}$/.test(msg?.id||''))throw Error('Mail acceptance not verified');return msg.id;
 };
}
// Private service only. No caller-supplied recipient, amount or booking ID.
export function makeLiveMailWorker({store,mailer,now=()=>Date.now()}){
 if(!store||typeof mailer!=='function')throw Error('Worker dependencies required');
 return async({method,path,raw=Buffer.alloc(0)})=>{
  if(method!=='POST'||path!=='/mail')return {status:404,body:{error:'Not found'}};
  if(!Buffer.isBuffer(raw)||raw.length>64)return {status:400,body:{error:'Empty object required'}};
  try{const x=JSON.parse(raw.toString('utf8'));if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length)throw Error();}catch{return {status:400,body:{error:'Empty object required'}};}
  let examined=0,sent=0,skipped=0,attention=0;
  try{for(const key of await store.queuedKeys()){
   let work;try{work=await store.claim(key,now());if(!work)continue;examined++;
    if(work.skip){await store.finish(key,'skipped');skipped++;continue;}
    const messageId=await mailer(work.event,work.booking);await store.finish(key,'sent',messageId);sent++;
   }catch{attention++;if(work)try{await store.finish(key,'needs_attention');}catch{}}
  }attention=Math.max(attention,await store.attentionCount());}catch{attention++;}
  return {status:attention?503:200,body:{examined,sent,skipped,attention}};
 };
}
