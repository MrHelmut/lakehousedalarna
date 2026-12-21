// Production candidate: scoped Firebase Auth identity, not Admin Firestore IAM.
// It can claim and finish outbox entries but cannot change a reservation.
const project='lake-house-dalarna-cleaning';
const idOk=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const kinds={owner_review:'pending_review',guest_confirmed:'confirmed',guest_rejected:'rejected',guest_expired:'expired'};
const keyOk=v=>typeof v==='string'&&idOk(v.slice(0,36))&&v[36]==='-'&&Object.hasOwn(kinds,v.slice(37));
const fail=()=>{throw Error('Scoped mail access not verified');};
const validEvent=(event,key)=>event&&idOk(event.id)&&Object.hasOwn(kinds,event.kind)&&event.id+'-'+event.kind===key;
export class ScopedMailStore {
 constructor({db,auth,expectedUid,doc,collection,query,where,limit,getDocsFromServer,runTransaction,serverTimestamp}){
  if(db?.app?.options?.projectId!==project||auth?.app?.options?.projectId!==project||typeof expectedUid!=='string'||expectedUid.length<10||![doc,collection,query,where,limit,getDocsFromServer,runTransaction,serverTimestamp].every(f=>typeof f==='function'))fail();
  Object.assign(this,{db,auth,expectedUid,doc,collection,query,where,limit,getDocsFromServer,runTransaction,serverTimestamp});
 }
 async verify(){const u=this.auth.currentUser;if(u?.uid!==this.expectedUid)fail();const token=await u.getIdTokenResult();if(this.auth.currentUser!==u||token.claims.booking_mailer!==true||token.claims.sub!==this.expectedUid||token.claims.aud!==project)fail();}
 async queuedKeys(){await this.verify();const {db,query,collection,where,limit,getDocsFromServer}=this;const q=await getDocsFromServer(query(collection(db,'bookingNextOutbox'),where('status','==','queued'),limit(10)));if(q.docs.length>10||q.docs.some(d=>!keyOk(d.id)))fail();return q.docs.map(d=>d.id);}
 async claim(key,now){
  if(!keyOk(key)||!Number.isFinite(now))fail();await this.verify();const {db,doc,runTransaction,serverTimestamp}=this;
  return runTransaction(db,async tx=>{
   await this.verify();const ref=doc(db,'bookingNextOutbox',key),snap=await tx.get(ref);
   if(!snap.exists())return null;const event=snap.data();if(!validEvent(event,key))fail();if(event.status!=='queued')return null;
   const bookingSnap=await tx.get(doc(db,'bookingNextRequests',event.id));if(!bookingSnap.exists())fail();const booking=bookingSnap.data();if(booking.id!==event.id)fail();
   // Claim first. The caller must finish queued stale notices as skipped; no
   // external mail operation is allowed inside the transaction.
   tx.set(ref,{status:'sending',attemptedAt:serverTimestamp()},{merge:true});
   const skip=booking.status!==kinds[event.kind]||(event.kind==='owner_review'&&(!Number.isFinite(booking.expiresAt)||booking.expiresAt<=now));
   return {event:{id:event.id,kind:event.kind},booking,skip};
  });
 }
 async finish(key,status,messageId){
  if(!keyOk(key)||!['sent','needs_attention','skipped'].includes(status)||status==='sent'&&!/^[A-Za-z0-9-]{1,80}$/.test(messageId||''))fail();await this.verify();const {db,doc,runTransaction,serverTimestamp}=this;
  return runTransaction(db,async tx=>{await this.verify();const ref=doc(db,'bookingNextOutbox',key),snap=await tx.get(ref);if(!snap.exists()||!validEvent(snap.data(),key)||snap.data().status!=='sending')fail();tx.set(ref,{status,finishedAt:serverTimestamp(),...(status==='sent'?{messageId}:{})},{merge:true});});
 }
 async attentionCount(){
  await this.verify();const {db,query,collection,where,limit,getDocsFromServer}=this;
  // A crash after provider acceptance may leave an event in 'sending'. Do not
  // resend it blindly, but surface it in the private worker report for review.
  const [a,b]=await Promise.all(['needs_attention','sending'].map(s=>getDocsFromServer(query(collection(db,'bookingNextOutbox'),where('status','==',s),limit(10)))));
  return a.docs.length+b.docs.length;
 }
}
