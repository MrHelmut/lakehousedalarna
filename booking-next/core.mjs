import { randomUUID } from 'node:crypto';

export class BookingError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const fail = (code, message) => { throw new BookingError(code, message); };
const dayMs = 86400000;
const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s+'T00:00:00Z')) && new Date(s+'T00:00:00Z').toISOString().slice(0,10) === s;
const dateKey = n => new Date(n).toISOString().slice(0,10);
const stockholmDate = n => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(n));
// Midnight in the property's local timezone. The fixed day boundary makes
// short-notice deadlines explicit, rather than displaying 48h past arrival.
function stockholmDayStart(key){
  if(!validDate(key))fail('dates','Invalid local date');
  const utc=Date.parse(key+'T00:00:00Z');
  const offset=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Stockholm',timeZoneName:'shortOffset'}).formatToParts(new Date(utc)).find(p=>p.type==='timeZoneName')?.value;
  const m=/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(offset||'');
  if(!m)fail('dates','Could not verify local timezone');
  return utc-(m[1]==='+'?1:-1)*(Number(m[2])*60+Number(m[3]||0))*60000;
}
const overlaps = (a,b) => a.arrival < b.departure && a.departure > b.arrival;
const active = s => !['rejected','expired','cancelled'].includes(s);
const required = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max;
const noControl = s => !/[\x00-\x1f\x7f]/.test(s);
export const deadlineMs = 24 * 3600000;

export function quote(input, pricing, now = Date.now()) {
  const {arrival, departure, adults, children} = input;
  const today = stockholmDate(now);
  if (!validDate(arrival) || !validDate(departure) || arrival < today || arrival >= departure) fail('dates','Invalid dates');
  if (!Number.isInteger(adults) || !Number.isInteger(children) || adults < 1 || children < 0 || adults+children > 6) fail('guests','1–6 guests including at least one adult');
  const guests=adults+children, nights=(Date.parse(departure)-Date.parse(arrival))/dayMs;
  const min = (arrival >= '2027-02-21' && arrival <= '2027-02-27') || (arrival >= '2027-03-04' && arrival <= '2027-03-06') ? 3 : 2;
  if (nights < min || nights > 366) fail('dates','Minimum stay or maximum range not satisfied');
  let baseCents=0,specialCents=0;
  for(let n=Date.parse(arrival); n<Date.parse(departure); n+=dayMs) {
    const key=dateKey(n);
    const base=pricing.nightlyPrices[key.slice(0,7)]?.[Number(key.slice(8))-1];
    if(key<pricing.firstDate||key>pricing.lastDate||!Number.isFinite(base)) fail('unpriced','Quote requires manual review');
    const vm=key>='2027-02-24'&&key<'2027-03-10';
    const excluded=pricing.monthlyDiscountExclusions.some(r=>key>=r.start&&key<r.end);
    const rate=nights>=28&&(vm||!excluded)?pricing.monthlyDiscount:vm&&nights>=7?0.10:0;
    const cents=Math.round((base*(1-rate)+Math.max(0,guests-pricing.includedGuests)*pricing.extraGuestNightly)*100);
    baseCents+=cents;
    if(key>='2027-01-07'&&key<'2027-01-10')specialCents+=cents;
  }
  const campaign=now<Date.parse('2027-01-24T00:00:00+01:00')&&arrival>='2027-01-04'&&departure<='2027-01-24';
  const discount=campaign?Math.round((baseCents-specialCents)*0.15)+Math.round(specialCents*0.20):0;
  const cleaning=pricing.cleaning*100,linen=guests*pricing.linenPerGuest*100;
  const total=baseCents-discount+cleaning+linen, deposit=Math.round(total/4);
  return {arrival,departure,adults,children,guests,nights,accommodation:baseCents-discount,discount,cleaning,linen,total,deposit,balance:total-deposit,currency:'sek',
    paymentTerms:{depositPercent:25,installmentPercent:25,finalPercent:50,installmentDaysBeforeArrival:90,finalDaysBeforeArrival:30,
      shortNotice:'Overdue instalments due within 48 hours after confirmation, never after the next scheduled instalment or check-in'}};
}

export function paymentSchedule(q,confirmedAt) {
  const today=stockholmDate(confirmedAt),d90=dateKey(Date.parse(q.arrival)-90*dayMs),d30=dateKey(Date.parse(q.arrival)-30*dayMs);
  const paid={kind:'deposit',amount:q.deposit,paid:true,paidAt:confirmedAt};
  if(today>=d30)return [paid,{kind:'remaining',amount:q.balance,paid:false,
    dueAt:Math.min(confirmedAt+48*3600000,Math.max(confirmedAt,stockholmDayStart(q.arrival))),beforeCheckin:true}];
  const next={kind:'installment',amount:q.deposit,paid:false};
  if(today>=d90){next.dueAt=Math.min(confirmedAt+48*3600000,stockholmDayStart(d30));next.noLaterThanDate=d30;}
  else next.dueDate=d90;
  return [paid,next,{kind:'final',amount:q.balance-q.deposit,paid:false,dueDate:d30}];
}

export function assertCalendar(q, calendar, now) {
  if(!calendar || !validDate(calendar.coverage_start)||!validDate(calendar.coverage_end)||!Array.isArray(calendar.booked_dates)||
      !Number.isFinite(Date.parse(calendar.updated_at))||now-Date.parse(calendar.updated_at)>24*3600000||
      Date.parse(calendar.updated_at)>now+300000) fail('calendar','Calendar requires a fresh check; use an ordinary enquiry');
  if(q.arrival<calendar.coverage_start||q.departure>calendar.coverage_end) fail('calendar','Outside verified calendar coverage');
  if(calendar.booked_dates.some(d=>d>=q.arrival&&d<q.departure)||
    (calendar.blocked_ranges||[]).some(r=>r.start<q.departure&&r.end>q.arrival)) fail('unavailable','Dates unavailable');
}
function details(input) {
  for (const [k,max] of [['name',60],['email',254],['phone',40],['country',80]]) {
    if(!required(input[k],max)||!noControl(input[k])) fail('guest','Invalid guest details');
  }
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) fail('guest','Invalid email');
  if(typeof input.message!=='string'||input.message.length>2000) fail('guest','Invalid message');
  if(input.termsAccepted!==true) fail('terms','Guests must accept booking and payment terms');
  if(!['sv','en','de','nl','fr'].includes(input.language)) fail('guest','Unsupported language');
  return {name:input.name.trim(),email:input.email.trim(),phone:input.phone.trim(),country:input.country.trim(),message:input.message.trim(),language:input.language};
}

// All state changes are serialized by Store.transaction. No calls to Stripe inside
// that transaction: remote operations are idempotent and ambiguous results stay blocked.
export class BookingFlow {
  constructor({store,stripe,pricing,calendar,priceGuard,now=()=>Date.now(),termsVersion='sandbox-v1',mode='test',releaseEnabled=false}) {
    if(!['test','live'].includes(mode)||(mode==='live'&&(releaseEnabled!==true||stripe?.mode!=='live'||store?.productionScope!==true||termsVersion==='sandbox-v1'||typeof priceGuard!=='function')))throw Error('Explicit production release configuration required');
    Object.assign(this,{store,stripe,pricing,calendar,priceGuard,now,termsVersion,mode});
  }
  async quote(input) {
    if(this.priceGuard)await this.priceGuard();
    const q=quote(input,this.pricing,this.now());
    // Same-day arrivals and a checkout that would cross the arrival date use
    // the unchanged ordinary enquiry route. No new authorization is opened.
    if(stockholmDayStart(q.arrival)-this.now()<=35*60000)fail('dates','Arrival too soon for card reservation; use an ordinary enquiry');
    assertCalendar(q,await this.calendar(),this.now());
    await this.store.transaction(tx=>this.assertFree(tx,q));
    return {...q,termsVersion:this.termsVersion};
  }
  assertFree(tx,q,id='') {
    if(tx.requests().some(r=>r.id!==id&&active(r.status)&&overlaps(r,q)) ||
       tx.external().some(r=>r.id!==id&&['reserved','confirmed','blocked'].includes(r.status)&&overlaps(r,q))) fail('unavailable','Dates are already held or booked');
  }
  async start(input) {
    const q=await this.quote(input), guest=details(input);
    if(q.total!==input.expectedTotal||q.deposit!==input.expectedDeposit||input.termsVersion!==this.termsVersion) fail('price_changed','Review the current price and terms');
    const id=randomUUID(), now=this.now();
    const r={...q,id,guest,createdAt:now,checkoutExpiresAt:now+35*60000,status:'creating_checkout',termsVersion:this.termsVersion,acceptedAt:now};
    await this.store.transaction(tx=>{this.assertFree(tx,r);tx.save(r);});
    try {
      const session=await this.stripe.create(r);
      if(!session.id||!session.url) throw new Error('Stripe session missing');
      await this.store.transaction(tx=>{const current=tx.get(id);if(current.status!=='creating_checkout')return;tx.save({...current,sessionId:session.id,status:'checkout_open'});});
      return {id,url:session.url};
    } catch(e) {
      await this.store.transaction(tx=>{const current=tx.get(id);if(current.status==='creating_checkout')tx.save({...current,status:'needs_attention',reason:'checkout_creation_uncertain'});});
      fail('payment','Checkout creation could not be verified; contact the host');
    }
  }
  verify(r,p) {
    if(!p||p.id!==r.paymentId&&r.paymentId||p.bookingId!==r.id||p.amount!==r.deposit||p.currency!=='sek'||p.captureMethod!=='manual'||p.livemode!==(this.mode==='live')) fail('payment_mismatch','Payment identifier, amount, mode or currency does not match');
  }
  async checkoutCompleted(id,sessionId) {
    const r=await this.store.transaction(tx=>tx.get(id));
    if(!r||r.sessionId!==sessionId) fail('unknown','Unknown checkout');
    if(['pending_review','approving','confirmed','declining','rejected','expired'].includes(r.status))return r.status;
    const p=await this.stripe.retrieveSession(sessionId);
    this.verify(r,p);
    if(p.status==='canceled'&&p.amountReceived===0)return this.store.transaction(tx=>{
      const current=tx.get(id);if(current.status!=='checkout_open')return current.status;
      tx.save({...current,paymentId:p.id,status:'expired',cancelReason:'expired',closedAt:this.now()});tx.notify(id,'guest_expired');return 'expired';
    });
    if(p.status!=='requires_capture'||p.amountCapturable!==r.deposit||p.amountReceived!==0)fail('payment','Payment not authorized for exact deposit');
    if(!Number.isFinite(p.authorizedAt)||p.authorizedAt<r.createdAt-60000||p.authorizedAt>this.now()+60000||!Number.isFinite(p.captureBefore))fail('payment','Authorization window not verified');
    const result=await this.store.transaction(tx=>{
      const current=tx.get(id);
      if(current.status==='pending_review'||current.status==='confirmed')return current.status;
      if(current.status!=='checkout_open')fail('state','Not awaiting checkout');
      const authorizedAt=Math.min(this.now(),p.authorizedAt);
      const expiresAt=Math.min(authorizedAt+deadlineMs,p.captureBefore-60000,stockholmDayStart(current.arrival));
      // A late verified event must not leave the calendar occupied forever.
      // First reserve the cancellation transition, then release only after
      // Stripe independently verifies canceled with zero captured amount.
      if(expiresAt<=this.now()){
        tx.save({...current,paymentId:p.id,status:'declining',authorizedAt,expiresAt,cancelReason:'expired'});return 'declining';
      }
      tx.save({...current,paymentId:p.id,status:'pending_review',authorizedAt,expiresAt});
      tx.notify(id,'owner_review');
      return 'pending_review';
    });
    if(result==='declining'){await this.reconcileOne(id);return (await this.store.transaction(tx=>tx.get(id))).status;}
    return result;
  }
  async approve(id, owner, airbnbChecked) {
    if(!owner?.uid||owner.role!=='owner'||airbnbChecked!==true)fail('owner','Owner and current Airbnb check required');
    const candidate=await this.store.transaction(tx=>tx.get(id));
    if(!candidate)fail('unknown','Unknown request');
    if(candidate.status==='confirmed')return 'confirmed';
    assertCalendar(candidate,await this.calendar(),this.now());
    const r=await this.store.transaction(tx=>{
      const v=tx.get(id);
      if(v.status==='confirmed')return v;
      if(v.status!=='pending_review'||v.expiresAt<=this.now())fail('state','Request expired or unavailable');
      this.assertFree(tx,v,id);
      const next={...v,status:'approving',approvedBy:owner.uid,approvalAt:this.now()};tx.save(next);return next;
    });
    if(r.status==='confirmed')return 'confirmed';
    // Retrieve before any capture; never use a guest-supplied amount.
    let p=await this.stripe.retrievePayment(r.paymentId);this.verify(r,p);
    if(p.status==='requires_capture') {
      if(r.expiresAt<=this.now()||!Number.isFinite(p.captureBefore)||p.captureBefore<=this.now()||p.amountReceived!==0||p.amountCapturable!==r.deposit)fail('expired','Capture window or exact deposit not verified');
      p=await this.stripe.capture(r.paymentId,r.deposit,'capture-'+id);this.verify(r,p);
    }
    if(p.status!=='succeeded'||p.amountReceived!==r.deposit)fail('payment','Capture not verified');
    return this.finishConfirmed(id,p);
  }
  async finishConfirmed(id,p) {
    return this.store.transaction(tx=>{
      const r=tx.get(id);this.verify(r,p);
      if(r.status==='confirmed')return 'confirmed';
      if(r.status!=='approving'||p.status!=='succeeded'||p.amountReceived!==r.deposit)fail('state','Payment requires owner review');
      const confirmedAt=this.now();
      tx.save({...r,status:'confirmed',confirmedAt,paid:r.deposit,paymentSchedule:paymentSchedule(r,confirmedAt)});
      tx.notify(id,'guest_confirmed');
      return 'confirmed';
    });
  }
  async decline(id, owner, expired=false) {
    if(!owner?.uid||owner.role!=='owner')fail('owner','Owner required');
    const r=await this.store.transaction(tx=>{
      const v=tx.get(id);
      if(!v)fail('unknown','Unknown request');
      if(['rejected','expired'].includes(v.status))return v;
      if(v.status!=='pending_review'||expired&&v.expiresAt>this.now())fail('state','Cannot cancel this request');
      const next={...v,status:'declining',cancelReason:expired?'expired':'rejected'};tx.save(next);return next;
    });
    if(['rejected','expired'].includes(r.status))return r.status;
    let p=await this.stripe.retrievePayment(r.paymentId);this.verify(r,p);
    if(p.status==='requires_capture') {p=await this.stripe.cancel(r.paymentId,'cancel-'+id);this.verify(r,p);}
    if(p.status!=='canceled'||p.amountReceived!==0)fail('payment','Cancellation uncertain; keep calendar held');
    return this.finishDeclined(id,p);
  }
  async finishDeclined(id,p) {
    return this.store.transaction(tx=>{const r=tx.get(id);this.verify(r,p);
      if(['rejected','expired'].includes(r.status))return r.status;
      if(r.status!=='declining'||p.status!=='canceled'||p.amountReceived!==0)fail('state','Cancellation not verified');
      tx.save({...r,status:r.cancelReason,closedAt:this.now()});tx.notify(id,'guest_'+r.cancelReason);return r.cancelReason;
    });
  }
  async reconcileOne(id) {
      const r=await this.store.transaction(tx=>tx.get(id));
      if(!r)return;
      if(r.status==='pending_review'){
        if(r.expiresAt<=this.now())await this.decline(r.id,{role:'owner',uid:'expiry'},true);
        else{
          const p=await this.stripe.retrievePayment(r.paymentId);this.verify(r,p);
          if(p.status==='canceled'&&p.amountReceived===0){
            const changed=await this.store.transaction(tx=>{const v=tx.get(r.id);if(v.status!=='pending_review')return false;tx.save({...v,status:'declining',cancelReason:'expired'});return true;});
            if(changed)await this.finishDeclined(r.id,p);
          }
        }
      }
      else if(r.status==='approving'){
        let p=await this.stripe.retrievePayment(r.paymentId);this.verify(r,p);
        // Never initiate a new charge in a scheduled job.
        if(p.status==='requires_capture'&&r.expiresAt<=this.now()){
          p=await this.stripe.cancel(r.paymentId,'cancel-'+r.id);this.verify(r,p);
        }
        if(p.status==='succeeded')await this.finishConfirmed(r.id,p);
        else if(p.status==='canceled'&&p.amountReceived===0)await this.store.transaction(tx=>{const v=tx.get(r.id);if(v.status==='approving'){tx.save({...v,status:'expired',cancelReason:'expired',closedAt:this.now()});tx.notify(v.id,'guest_expired');}});
      }else if(r.status==='declining'){
        let p=await this.stripe.retrievePayment(r.paymentId);this.verify(r,p);
        // An interrupted cancellation can be retried with the same idempotency key.
        // The reconciler never initiates a capture.
        if(p.status==='requires_capture'){p=await this.stripe.cancel(r.paymentId,'cancel-'+r.id);this.verify(r,p);}
        if(p.status==='canceled')await this.finishDeclined(r.id,p);
      }else if(r.status==='checkout_open'){
        const session=await this.stripe.sessionStatus(r.sessionId);
        if(session.status==='complete')await this.checkoutCompleted(r.id,r.sessionId);
        else if(session.status==='expired')await this.store.transaction(tx=>{const v=tx.get(r.id);if(v.status==='checkout_open')tx.save({...v,status:'expired'});});
      }
  }
  async reconcile() {
    const requests=await this.store.transaction(tx=>tx.requests());
    const errors=[];
    for(const r of requests)try{await this.reconcileOne(r.id);}catch{errors.push(r.id);}
    return errors;
  }
}

// Sandbox only. Implements the same transaction interface as the future Firestore adapter.
export class MemoryStore {
  constructor(external=[]) {this.data=new Map();this.outbox=new Map();this.entries=external;this.tail=Promise.resolve();}
  transaction(fn) {
    const work=async()=>{
      const data=structuredClone(this.data),outbox=structuredClone(this.outbox);
      const tx={get:id=>data.get(id),requests:()=>[...data.values()],external:()=>structuredClone(this.entries),
        save:r=>data.set(r.id,structuredClone(r)),notify:(id,kind)=>outbox.set(id+':'+kind,{id,kind})};
      const result=await fn(tx);this.data=data;this.outbox=outbox;return structuredClone(result);
    };
    const p=this.tail.then(work,work);this.tail=p.catch(()=>{});return p;
  }
}
