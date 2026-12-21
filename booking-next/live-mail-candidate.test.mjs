import test from 'node:test';
import assert from 'node:assert/strict';
import {makeLiveMailCandidate,makeLiveMailWorker} from './live-mail-candidate.mjs';
import {ScopedMailStore} from './scoped-mail-store.mjs';
const id='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',now=Date.parse('2026-12-21T11:00:00Z');
const b={id,status:'pending_review',arrival:'2027-01-08',departure:'2027-01-10',guest:{name:'Synthetic Guest',email:'guest@example.test',language:'sv'},guests:2,total:1000000,deposit:250000,balance:750000,paymentId:'pi_Test',expiresAt:now+3600000};
const ev=kind=>({id,kind});
const opts={key:'re_FictionalTestOnlyKey',ownerInbox:'owner@example.test',replyTo:'reply@example.test',releaseEnabled:true,now:()=>now};
test('live mail requires explicit release and uses only fixed provider and verified recipients',async()=>{
 assert.throws(()=>makeLiveMailCandidate({...opts,releaseEnabled:false}));
 const calls=[],mailer=makeLiveMailCandidate({...opts,fetcher:async(url,o)=>{calls.push({url,headers:o.headers,body:JSON.parse(o.body)});return {ok:true,json:async()=>({id:'msg-Fictional'})};}});
 await mailer(ev('owner_review'),b);
 const confirmed={...b,status:'confirmed',paid:b.deposit,paymentSchedule:[{kind:'deposit',amount:b.deposit,paid:true},{kind:'remaining',amount:b.balance,paid:false,dueAt:now+86400000,beforeCheckin:true}]};
 await mailer(ev('guest_confirmed'),confirmed);await mailer(ev('guest_rejected'),{...b,status:'rejected',cancelReason:'rejected'});await mailer(ev('guest_expired'),{...b,status:'expired',cancelReason:'expired'});
 assert.equal(calls.length,4);assert.deepEqual(calls.map(c=>c.body.to),[['owner@example.test'],['guest@example.test'],['guest@example.test'],['guest@example.test']]);
 assert(calls.every(c=>c.url==='https://api.resend.com/emails'&&c.body.reply_to==='reply@example.test'&&c.body.from.includes('booking@lakehousedalarna.com')));
 assert.equal(new Set(calls.map(c=>c.headers['Idempotency-Key'])).size,4);assert.match(calls[0].body.text,/godk\u00e4nnande/);assert.match(calls[1].body.subject,/Bokningsbekr\u00e4ftelse/);
 for(const [event,data] of [[ev('guest_confirmed'),b],[ev('guest_confirmed'),{...confirmed,paid:1}],[ev('owner_review'),{...b,expiresAt:now-1}],[ev('guest_rejected'),{...b,status:'rejected',cancelReason:'rejected',paid:1}],[ev('owner_review'),{...b,guest:{...b.guest,email:'a@example.test,b@example.test'}}],[{...ev('owner_review'),id:'wrong'},b]])await assert.rejects(mailer(event,data));
 assert.equal(calls.length,4);
});
test('private worker refuses arbitrary recipients and never retries ambiguous send blindly',async()=>{
 const rows=new Map([['a','queued'],['b','queued'],['c','queued']]);let sends=0;
 const worker=makeLiveMailWorker({now:()=>now,store:{queuedKeys:async()=>[...rows.keys()].filter(k=>rows.get(k)==='queued'),claim:async k=>{rows.set(k,'sending');return {event:ev('owner_review'),booking:b,skip:k==='c'};},finish:async(k,s)=>rows.set(k,s),attentionCount:async()=>[...rows.values()].filter(s=>s==='needs_attention').length},mailer:async()=>{if(++sends===2)throw Error('Network failed after send');return 'message-fake';}});
 const req=body=>({method:'POST',path:'/mail',raw:Buffer.from(JSON.stringify(body))});
 assert.equal((await worker(req({recipient:'unexpected@example.test'}))).status,400);
 const result=await worker(req({}));assert.deepEqual(result.body,{examined:3,sent:1,skipped:1,attention:1});
 assert.equal((await worker(req({}))).body.examined,0);assert.equal(sends,2);
});
test('scoped worker atomically claims and finishes only named event and request; no booking write',async()=>{
 const key=id+'-owner_review',projectId='lake-house-dalarna-cleaning',uid='synthetic-mailer';
 const rows=new Map([['bookingNextOutbox/'+key,{id,kind:'owner_review',status:'queued'}],['bookingNextRequests/'+id,b]]),writes=[];let chain=Promise.resolve();
 const db={app:{options:{projectId}}},auth={app:{options:{projectId}},currentUser:{uid,getIdTokenResult:async()=>({claims:{sub:uid,aud:projectId,booking_mailer:true}})}};
 const store=new ScopedMailStore({db,auth,expectedUid:uid,doc:(_db,c,k)=>c+'/'+k,collection:(_db,c)=>c,query:(c,...f)=>({c,f}),where:(...a)=>a,limit:n=>n,getDocsFromServer:async({c,f})=>({docs:[...rows].filter(([k,v])=>k.startsWith(c+'/')&&v.status===f[0][2]).map(([k])=>({id:k.split('/')[1]}))}),runTransaction:(_db,fn)=>{const task=chain.then(()=>fn({get:async k=>({exists:()=>rows.has(k),data:()=>rows.get(k)}),set:(k,v)=>{writes.push(k);rows.set(k,{...rows.get(k),...v});}}));chain=task.catch(()=>{});return task;},serverTimestamp:()=>now});
 assert.deepEqual(await store.queuedKeys(),[key]);const results=await Promise.all([store.claim(key,now),store.claim(key,now)]);assert.equal(results.filter(Boolean).length,1);assert.equal(results[0].skip,false);
 await store.finish(key,'sent','message-id');assert.equal(rows.get('bookingNextOutbox/'+key).status,'sent');assert.equal(await store.attentionCount(),0);assert(writes.every(k=>k==='bookingNextOutbox/'+key));assert.equal(await store.claim(key,now),null);
 auth.currentUser={uid:'wrong'};await assert.rejects(store.queuedKeys());
});
