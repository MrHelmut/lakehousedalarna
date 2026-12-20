import { assertStageFirestore } from './stage-config.mjs';
// Existing Firebase project, but exclusively the dedicated NAMED test database.
// The runtime must also have IAM limited to that database. The default DB is never used.
export class FirestoreStageStore {
  constructor({db,projectId,serverTimestamp}) {
    assertStageFirestore(db,projectId);
    Object.assign(this,{db,serverTimestamp});
  }
  async claimConfirmation(id){
    const db=this.db,event=db.doc('bookingNextOutbox/'+id+'-guest_confirmed');
    return db.runTransaction(async tx=>{
      const [e,b]=await Promise.all([tx.get(event),tx.get(db.doc('bookingNextRequests/'+id))]);
      const booking=b.data();
      if(e.data()?.status!=='queued'||booking?.status!=='confirmed'||booking.paid!==booking.deposit||!booking.guest?.email?.endsWith('@example.invalid')||!/^SYNTHETIC\b/.test(booking.guest?.name||''))return null;
      tx.update(event,{status:'sending',attemptedAt:this.serverTimestamp()});return booking;
    });
  }
  async finishConfirmation(id,status,messageId){
    if(!['sent','needs_attention'].includes(status))throw Error('Invalid delivery status');
    const ref=this.db.doc('bookingNextOutbox/'+id+'-guest_confirmed');
    await this.db.runTransaction(async tx=>{
      const snap=await tx.get(ref);if(snap.data()?.status!=='sending')return;
      tx.update(ref,{status,finishedAt:this.serverTimestamp(),...(status==='sent'?{messageId}:{})});
    });
  }
  async confirmationStatus(id){
    if(typeof id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(id))throw Error('Invalid booking id');
    const snap=await this.db.doc('bookingNextOutbox/'+id+'-guest_confirmed').get();
    return snap.exists?snap.data().status:'not_queued';
  }
  async queuedOwnerReviewIds(limit=10){
    if(!Number.isInteger(limit)||limit<1||limit>10)throw Error('Invalid mail batch size');
    const snap=await this.db.collection('bookingNextOutbox').where('kind','==','owner_review').where('status','==','queued').limit(limit).get();
    return snap.docs.map(d=>d.data().id);
  }
  async claimOwnerReview(id,now){
    if(typeof id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(id)||!Number.isFinite(now))throw Error('Invalid test mail claim');
    const db=this.db,event=db.doc('bookingNextOutbox/'+id+'-owner_review');
    return db.runTransaction(async tx=>{
      const [e,b]=await Promise.all([tx.get(event),tx.get(db.doc('bookingNextRequests/'+id))]);
      if(e.data()?.kind!=='owner_review'||e.data()?.status!=='queued')return null;
      const booking=b.data();
      if(!booking||!/^SYNTHETIC\b/.test(booking.guest?.name||'')||!booking.guest?.email?.endsWith('@example.invalid')||
         booking.status!=='pending_review'||!(booking.expiresAt>now)){
        tx.update(event,{status:'skipped',finishedAt:this.serverTimestamp()});return null;
      }
      tx.update(event,{status:'sending',attemptedAt:this.serverTimestamp()});return booking;
    });
  }
  async finishOwnerReview(id,status,messageId){
    if(typeof id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(id)||!['sent','skipped','needs_attention'].includes(status)||
       (status==='sent'&&(typeof messageId!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(messageId))))throw Error('Invalid owner delivery state');
    const ref=this.db.doc('bookingNextOutbox/'+id+'-owner_review');
    await this.db.runTransaction(async tx=>{
      const snap=await tx.get(ref);if(snap.data()?.status!=='sending')return;
      tx.update(ref,{status,finishedAt:this.serverTimestamp(),...(status==='sent'?{messageId}:{})});
    });
  }
  async transaction(fn) {
    const db=this.db;
    return db.runTransaction(async transaction=>{
      // Share the ownerBookingLocks/main revision with owner-created blocks.
      const lock=db.doc('ownerBookingLocks/main');
      const [lockSnap,reqSnap,bookingSnap]=await Promise.all([
        transaction.get(lock),transaction.get(db.collection('bookingNextRequests')),transaction.get(db.collection('bookings'))
      ]);
      const entries=new Map(reqSnap.docs.map(d=>[d.id,d.data()]));
      if(entries.size>=100)throw Error('Test data limit reached; operator review required');
      const changes=new Map(),notifications=new Map();
      const external=bookingSnap.docs.filter(d=>!d.id.startsWith('owner-bookingnext-')).map(d=>({id:d.id,...d.data()}));
      const tx={get:id=>entries.get(id),requests:()=>[...entries.values()],external:()=>external,
        save:r=>{entries.set(r.id,r);changes.set(r.id,r);},
        notify:(id,kind)=>notifications.set(id+'-'+kind,{id,kind})};
      const result=await fn(tx);
      for(const [id,r] of changes){
        transaction.set(db.doc('bookingNextRequests/'+id),r);
        const mirrorId='owner-bookingnext-'+id, closed=['expired','rejected','cancelled'].includes(r.status);
        const status=closed?'cancelled':r.status==='confirmed'?'confirmed':'reserved';
        transaction.set(db.doc('ownerAvailability/'+mirrorId),{start:r.arrival,end:r.departure,active:!closed});
        // PII beyond the minimal cleaning data stays in the server-only request.
        transaction.set(db.doc('bookings/'+mirrorId),{source:'direct-portal',status,arrival:r.arrival,
          departure:r.departure,guestName:status==='confirmed'?r.guest.name:'',guests:String(r.guests),
          noteLanguage:['sv','en','de'].includes(r.guest.language)?r.guest.language:'en',
          address:'TEST — not a real cleaning assignment',updatedAt:this.serverTimestamp(),updatedBy:'booking-test-backend'},{merge:true});
      }
      for(const [key,event] of notifications)transaction.create(db.doc('bookingNextOutbox/'+key),{...event,createdAt:this.serverTimestamp(),status:'queued'});
      if(changes.size)transaction.set(lock,{revision:(lockSnap.exists?lockSnap.data().revision:0)+1});
      return result;
    });
  }
}
