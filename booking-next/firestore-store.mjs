// Staging infrastructure only. Refuses the existing production Firebase project.
// Mirrors reserved/confirmed records exactly as the existing owner portal expects.
export class FirestoreStageStore {
  constructor({db,projectId,serverTimestamp}) {
    if(!/^lake-house-dalarna-booking-test(?:-[a-z0-9]+)?$/.test(projectId||'') ||
      db.projectId && db.projectId!==projectId)throw Error('Use an isolated booking-test Firebase project');
    Object.assign(this,{db,serverTimestamp});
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
          address:'Harn�sudden 26',updatedAt:this.serverTimestamp(),updatedBy:'booking-test-backend'},{merge:true});
      }
      for(const [key,event] of notifications)transaction.create(db.doc('bookingNextOutbox/'+key),{...event,createdAt:this.serverTimestamp(),status:'queued'});
      if(changes.size)transaction.set(lock,{revision:(lockSnap.exists?lockSnap.data().revision:0)+1});
      return result;
    });
  }
}
