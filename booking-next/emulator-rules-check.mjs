// Run ONLY with firebase emulators:exec --project demo-lhd-booking --only firestore.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initializeTestEnvironment,assertFails,assertSucceeds} from '@firebase/rules-unit-testing';
import {doc,getDoc,getDocs,collection,setDoc,writeBatch,serverTimestamp,runTransaction,query,limit,getDocsFromServer} from 'firebase/firestore';
if(!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))throw Error('Local emulator required');
const projectId='demo-lhd-booking',backend='__BOOKING_BACKEND_UID_NOT_SET__',mailer='__BOOKING_MAILER_UID_NOT_SET__',owner='owner-test',cleaner='cleaner-test';
const env=await initializeTestEnvironment({projectId,firestore:{rules:await readFile(new URL('./firestore-production-candidate.rules',import.meta.url),'utf8')}});
const id='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',mirror='owner-bookingnext-'+id,manual='owner-manual',privateBooking='existing-private';
const guest={name:'Synthetic Guest',email:'synthetic@example.invalid',phone:'+4600000000',country:'SE',message:'Test only',language:'sv'};
const original={id,arrival:'2027-01-08',departure:'2027-01-10',adults:2,children:0,guests:2,nights:2,accommodation:8000,discount:0,cleaning:1000,linen:1000,total:10000,deposit:2500,balance:7500,currency:'sek',guest,createdAt:100,checkoutExpiresAt:200,status:'creating_checkout',termsVersion:'test',acceptedAt:100,paymentTerms:{depositPercent:25}};
const backendDb=env.authenticatedContext(backend,{booking_backend:true}).firestore(), mailDb=env.authenticatedContext(mailer,{booking_mailer:true}).firestore(), ownerDb=env.authenticatedContext(owner,{email_verified:true}).firestore(),cleanerDb=env.authenticatedContext(cleaner,{email_verified:true}).firestore(),guestDb=env.unauthenticatedContext().firestore();
const badBackend=env.authenticatedContext('wrong-uid',{booking_backend:true}).firestore(),badClaim=env.authenticatedContext(backend,{}).firestore();
let passed=0;
async function check(name,fn){await fn();passed++;console.log('PASS '+name);}
function mirrorData(r){return {source:'direct-payment',status:r.status==='confirmed'?'confirmed':['expired','rejected'].includes(r.status)?'cancelled':'reserved',arrival:r.arrival,departure:r.departure,guestName:r.status==='confirmed'?r.guest.name:'',guests:String(r.guests),noteLanguage:'sv',address:'Harn\u00e4sudden 26',updatedAt:serverTimestamp(),updatedBy:backend};}
function paymentWrite(db,revision,r,{event,skipLock=false,wrongRange=false}={}){const b=writeBatch(db);b.set(doc(db,'bookingNextRequests',id),r);b.set(doc(db,'ownerAvailability',mirror),{start:r.arrival,end:wrongRange?'2027-01-11':r.departure,active:!['expired','rejected'].includes(r.status)});b.set(doc(db,'bookings',mirror),mirrorData(r),{merge:true});if(!skipLock)b.set(doc(db,'ownerBookingLocks','main'),{revision});if(event)b.set(doc(db,'bookingNextOutbox',id+'-'+event),{id,kind:event,status:'queued',createdAt:serverTimestamp()});return b.commit();}
function manualWrite(db,revision,{skipLock=false,id=manual}={}){const b=writeBatch(db);b.set(doc(db,'bookings',id),{source:'direct-portal',status:'blocked',arrival:'2027-01-11',departure:'2027-01-12',guestName:'',guests:'',noteLanguage:'sv',address:'Harn\u00e4sudden 26',updatedBy:owner,updatedAt:serverTimestamp()});b.set(doc(db,'ownerAvailability',id),{start:'2027-01-11',end:'2027-01-12',active:true});if(!skipLock)b.set(doc(db,'ownerBookingLocks','main'),{revision});return b.commit();}
try{
 await env.withSecurityRulesDisabled(async c=>{const db=c.firestore();await setDoc(doc(db,'members',owner),{active:true,role:'owner'});await setDoc(doc(db,'members',cleaner),{active:true,role:'cleaner'});await setDoc(doc(db,'bookings',privateBooking),{guestName:'Private Example',status:'confirmed',source:'airbnb'});});
 await check('owner manual block remains compatible with lock',()=>assertSucceeds(manualWrite(ownerDb,1)));
 await check('Borlange cleaning flow still works and payment identities cannot access it',async()=>{const ref=db=>doc(db,'borlangeCleanings','synthetic-borlange');await assertSucceeds(setDoc(ref(ownerDb),{day:'2027-01-08',note:'Synthetic only',doneAt:null,createdAt:serverTimestamp(),createdBy:owner}));await assertSucceeds(getDoc(ref(cleanerDb)));for(const db of [backendDb,mailDb,guestDb])await assertFails(getDoc(ref(db)));await assertSucceeds(setDoc(ref(cleanerDb),{doneAt:serverTimestamp()},{merge:true}));await assertFails(setDoc(ref(cleanerDb),{note:'Changed'},{merge:true}));});
 await check('manual block without advancing lock denied',()=>assertFails(manualWrite(ownerDb,2,{skipLock:true,id:'owner-unlocked'})));
 await check('anonymous can read only public date mirror',async()=>{await assertSucceeds(getDoc(doc(guestDb,'ownerAvailability',manual)));await assertFails(getDoc(doc(guestDb,'bookings',privateBooking)));await assertFails(getDocs(collection(guestDb,'bookingNextRequests')));});
 await check('backend cannot read existing private booking or members',async()=>{await assertFails(getDoc(doc(backendDb,'bookings',privateBooking)));await assertFails(getDoc(doc(backendDb,'members',owner)));await assertFails(getDocs(collection(backendDb,'bookings')));});
 await check('UID and custom claim both required',async()=>{await assertFails(paymentWrite(badBackend,2,original));await assertFails(paymentWrite(badClaim,2,original));});
 await check('backend cannot create request without both mirrors and lock',async()=>{await assertFails(setDoc(doc(backendDb,'bookingNextRequests',id),original));await assertFails(paymentWrite(backendDb,2,original,{skipLock:true}));await assertFails(paymentWrite(backendDb,2,original,{wrongRange:true}));});
 await check('backend creates locked reservation atomically',()=>assertSucceeds(paymentWrite(backendDb,2,original)));
 await check('mailer cannot read a request before its outbox event exists',()=>assertFails(getDoc(doc(mailDb,'bookingNextRequests',id))));
 await check('anonymous and cleaner cannot view payment details',async()=>{for(const db of [guestDb,cleanerDb,ownerDb])await assertFails(getDoc(doc(db,'bookingNextRequests',id)));const pub=await getDoc(doc(guestDb,'ownerAvailability',mirror));assert.deepEqual(pub.data(),{start:original.arrival,end:original.departure,active:true});});
 const open={...original,status:'checkout_open',sessionId:'cs_test_fake'};
 await check('checkout-open transition and lock succeed',()=>assertSucceeds(paymentWrite(backendDb,3,open)));
 const pending={...open,status:'pending_review',paymentId:'pi_fake',authorizedAt:130,expiresAt:190};
 await check('pending review atomically queues one owner notice',()=>assertSucceeds(paymentWrite(backendDb,4,pending,{event:'owner_review'})));
 await check('wrong amount or premature confirmation denied',async()=>{await assertFails(paymentWrite(backendDb,5,{...pending,total:11000,deposit:2750,balance:8250,status:'approving',approvalAt:140,approvedBy:owner}));await assertFails(paymentWrite(backendDb,5,{...pending,status:'confirmed',paid:2500,paymentSchedule:[]}));});
 await check('mailer can claim notice but not change booking or lock',async()=>{await assertSucceeds(getDoc(doc(mailDb,'bookingNextRequests',id)));await assertFails(getDocs(collection(mailDb,'bookingNextRequests')));await assertFails(getDoc(doc(mailDb,'bookings',privateBooking)));await assertFails(setDoc(doc(mailDb,'ownerBookingLocks','main'),{revision:5}));const e=doc(mailDb,'bookingNextOutbox',id+'-owner_review');await assertSucceeds(setDoc(e,{status:'sending',attemptedAt:serverTimestamp()},{merge:true}));await assertSucceeds(setDoc(e,{status:'sent',finishedAt:serverTimestamp(),messageId:'synthetic'},{merge:true}));});
 await check('owner portal cannot change financial state directly',()=>assertFails(setDoc(doc(ownerDb,'bookings',mirror),{status:'confirmed'},{merge:true})));
 const approving={...pending,status:'approving',approvedBy:owner,approvalAt:140};
 await check('approved transition then confirmed writes cleaning mirror and email',async()=>{await assertSucceeds(paymentWrite(backendDb,5,approving));await assertSucceeds(paymentWrite(backendDb,6,{...approving,status:'confirmed',confirmedAt:150,paid:2500,paymentSchedule:[{amount:2500,paid:true}]},{event:'guest_confirmed'}));const s=await getDoc(doc(cleanerDb,'bookings',mirror));assert.equal(s.data().status,'confirmed');assert.equal(s.data().guestName,guest.name);assert(!('email' in s.data()));});
 await check('backend cannot reset sent outbox or alter existing booking',async()=>{await assertFails(setDoc(doc(backendDb,'bookingNextOutbox',id+'-owner_review'),{status:'queued'},{merge:true}));await assertFails(setDoc(doc(backendDb,'bookings',privateBooking),{status:'cancelled'},{merge:true}));});
 await check('server-read lists under shared lock accessible only as backend',async()=>{await runTransaction(backendDb,async tx=>{const lock=await tx.get(doc(backendDb,'ownerBookingLocks','main'));assert.equal(lock.data().revision,6);const [requests,ranges]=await Promise.all([getDocsFromServer(query(collection(backendDb,'bookingNextRequests'),limit(501))),getDocsFromServer(query(collection(backendDb,'ownerAvailability'),limit(501)))]);assert.equal(requests.size,1);assert.equal(ranges.size,2);});});
 const quotaWindow=()=>{const t=Date.now();return {dayStart:Math.floor(t/86400000)*86400000,minuteStart:Math.floor(t/60000)*60000,dailyCount:1,minuteCount:1};};
 await check('only scoped backend can read or advance fixed quota records',async()=>{
  for(const db of [guestDb,cleanerDb,ownerDb,mailDb,badBackend,badClaim]){await assertFails(setDoc(doc(db,'bookingNextLimits','start'),quotaWindow()));await assertFails(getDoc(doc(db,'bookingNextLimits','start')));}
  await assertFails(setDoc(doc(backendDb,'bookingNextLimits','unknown'),quotaWindow()));
  await assertSucceeds(setDoc(doc(backendDb,'bookingNextLimits','start'),quotaWindow()));await assertSucceeds(getDoc(doc(backendDb,'bookingNextLimits','start')));await assertFails(getDocs(collection(backendDb,'bookingNextLimits')));
 });
 await check('quota counters are bounded, monotonic and tied to server time',async()=>{
  const ref=doc(backendDb,'bookingNextLimits','start'),snapshot=(await getDoc(ref)).data();
  await assertFails(setDoc(ref,snapshot));await assertFails(setDoc(ref,{...snapshot,dailyCount:99,minuteCount:99}));await assertFails(setDoc(ref,{...snapshot,minuteStart:snapshot.minuteStart+60000,dailyCount:2,minuteCount:1}));await assertFails(setDoc(ref,{...snapshot,minuteStart:snapshot.minuteStart-60000,dailyCount:2,minuteCount:1}));
  for(let i=2;i<=5;i++)await assertSucceeds(setDoc(ref,{...snapshot,dailyCount:i,minuteCount:i}));
  await assertFails(setDoc(ref,{...snapshot,dailyCount:6,minuteCount:6}));
  await assertSucceeds(setDoc(doc(backendDb,'bookingNextLimits','owner'),quotaWindow()));
 });
 console.log('RULES TESTS PASSED '+passed+'/'+passed);
}finally{await env.cleanup();}
