// Production candidate, NOT deployed. Uses Firebase Auth ID tokens and the
// client SDK, not a Google IAM database role that bypasses Security Rules.
// Every calendar writer must participate in ownerBookingLocks/main. Never
// wire this to production until the matching rules pass an emulator test.
const project='lake-house-dalarna-cleaning',prefix='owner-bookingnext-';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const closed=new Set(['expired','rejected','cancelled']);
const states=new Set(['creating_checkout','checkout_open','pending_review','approving','confirmed','declining','rejected','expired','cancelled','needs_attention']);
const events=new Set(['owner_review','guest_confirmed','guest_rejected','guest_expired']);
const fail=()=>{throw Error('Scoped calendar requires operator review');};
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const range=(start,end)=>date(start)&&date(end)&&start<end;
const validRequest=(r,id)=>r&&uuid.test(id)&&r.id===id&&states.has(r.status)&&range(r.arrival,r.departure)&&r.guest&&typeof r.guest.name==='string'&&Number.isInteger(r.guests)&&r.guests>=1&&r.guests<=6;
export const bookingMirrorId=id=>{if(!uuid.test(id))fail();return prefix+id;};
export function dateMirror(r){return {start:r.arrival,end:r.departure,active:!closed.has(r.status)};}
export function scopedCalendarRows(requestDocs,availabilityDocs){
 if(requestDocs.length>500||availabilityDocs.length>500)fail();
 const records=new Map(),mirrors=new Map(),external=[];
 for(const d of requestDocs){const r=d.data();if(!validRequest(r,d.id)||records.has(d.id))fail();records.set(d.id,r);}
 for(const d of availabilityDocs){const m=d.data();if(!m||typeof m.active!=='boolean'||!range(m.start,m.end))fail();if(d.id.startsWith(prefix)){const id=d.id.slice(prefix.length),r=records.get(id);if(!r||mirrors.has(id)||JSON.stringify([m.start,m.end,m.active])!==JSON.stringify([r.arrival,r.departure,!closed.has(r.status)]))fail();mirrors.set(id,m);}else if(m.active)external.push({id:d.id,arrival:m.start,departure:m.end,status:'blocked'});}
 if(mirrors.size!==records.size)fail();return {records,external};
}
export class ScopedCalendarStore{
 constructor({db,auth,expectedUid,doc,collection,query,limit,getDocsFromServer,runTransaction,serverTimestamp}){
   if(db?.app?.options?.projectId!==project||auth?.app?.options?.projectId!==project||typeof expectedUid!=='string'||expectedUid.length<10||![doc,collection,query,limit,getDocsFromServer,runTransaction,serverTimestamp].every(f=>typeof f==='function'))fail();
   Object.assign(this,{db,auth,expectedUid,doc,collection,query,limit,getDocsFromServer,runTransaction,serverTimestamp,productionScope:true});
 }
 async verify(){const u=this.auth.currentUser;if(u?.uid!==this.expectedUid)fail();const token=await u.getIdTokenResult();if(this.auth.currentUser!==u||token.claims.booking_backend!==true||token.claims.sub!==this.expectedUid||token.claims.aud!==project)fail();}
 async transaction(fn){
   await this.verify();const {db,doc,collection,query,limit,getDocsFromServer,runTransaction,serverTimestamp,expectedUid}=this;
   return runTransaction(db,async transaction=>{
     await this.verify();const lock=doc(db,'ownerBookingLocks','main'),before=await transaction.get(lock);
     const revision=before.exists()?before.data().revision:0;if(!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER)fail();
     // JS client transactions can read docs but not collection queries. Read the
     // lock BEFORE both server-only queries; a concurrent writer changes the
     // lock and Firestore retries the entire transaction. Never use cached data.
     const [a,b]=await Promise.all(['bookingNextRequests','ownerAvailability'].map(name=>getDocsFromServer(query(collection(db,name),limit(501)))));
     const {records,external}=scopedCalendarRows(a.docs,b.docs),changes=new Map(),notifications=new Map();
     const tx={get:id=>records.get(id),requests:()=>[...records.values()],external:()=>external,
       save:r=>{if(!validRequest(r,r?.id)||(!records.has(r.id)&&records.size>=500))fail();records.set(r.id,r);changes.set(r.id,r);},
       notify:(id,kind)=>{if(!uuid.test(id)||!events.has(kind))fail();notifications.set(id+'-'+kind,{id,kind});}};
     const result=await fn(tx);
     // All transaction reads precede writes, and existing events are never reset.
     const eventRows=await Promise.all([...notifications].map(async([key,event])=>{const ref=doc(db,'bookingNextOutbox',key);return {ref,event,snap:await transaction.get(ref)};}));
     for(const [id,r] of changes){
       const mirror=bookingMirrorId(id),status=closed.has(r.status)?'cancelled':r.status==='confirmed'?'confirmed':'reserved';
       transaction.set(doc(db,'bookingNextRequests',id),r);
       transaction.set(doc(db,'ownerAvailability',mirror),dateMirror(r));
       transaction.set(doc(db,'bookings',mirror),{source:'direct-payment',status,arrival:r.arrival,departure:r.departure,guestName:status==='confirmed'?r.guest.name:'',guests:String(r.guests),noteLanguage:['sv','en','de'].includes(r.guest.language)?r.guest.language:'en',address:'Harn\u00e4sudden 26',updatedAt:serverTimestamp(),updatedBy:expectedUid},{merge:true});
     }
     for(const {ref,event,snap} of eventRows)if(!snap.exists())transaction.set(ref,{...event,status:'queued',createdAt:serverTimestamp()});
     if(changes.size)transaction.set(lock,{revision:revision+1});
     return result;
   });
 }
}

