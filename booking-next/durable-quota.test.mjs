import test from 'node:test';
import assert from 'node:assert/strict';
import {nextQuota,makeDurableQuota} from './durable-quota.mjs';
const time=Date.parse('2026-12-21T11:30:00Z');
test('per-minute and per-day counters are bounded and reset only at fixed time boundaries',()=>{
 let old=null;
 for(let i=0;i<5;i++)old=nextQuota(old,'start',time);
 assert.equal(nextQuota(old,'start',time+59999),null);
 old=nextQuota(old,'start',time+60000);assert.equal(old.dailyCount,6);assert.equal(old.minuteCount,1);
 old={...old,dailyCount:50};assert.equal(nextQuota(old,'start',time+120000),null);
 const next=nextQuota(old,'start',time+86400000);assert.equal(next.dailyCount,1);assert.equal(next.minuteCount,1);
});
test('invalid, future and rolled-back counter states fail closed',()=>{
 const old=nextQuota(null,'start',time);
 for(const bad of [{...old,dayStart:1},{...old,minuteCount:-1},{...old,extra:true},{...old,minuteStart:old.minuteStart+60000},{...old,dailyCount:0}])assert.throws(()=>nextQuota(bad,'start',time));
 assert.throws(()=>nextQuota(old,'unexpected',time));assert.throws(()=>nextQuota(old,'start',time-1));
});
test('all concurrent requests share transactional limits; owners are isolated from guest quota',async()=>{
 const records=new Map();let queue=Promise.resolve(),current=time;
 const store={productionScope:true,db:{},verify:async()=>{},doc:(_db,c,k)=>c+'/'+k,runTransaction:(_db,fn)=>{
  const task=queue.then(()=>fn({get:async k=>({exists:()=>records.has(k),data:()=>records.get(k)}),set:(k,v)=>records.set(k,v)}));queue=task.catch(()=>{});return task;
 }};
 const {quota,ownerGuard}=makeDurableQuota({store,now:()=>current});
 assert.equal((await Promise.all(Array.from({length:20},()=>quota('/start')))).filter(Boolean).length,5);
 assert.equal(await ownerGuard(),true);assert.equal(await quota('/quote'),true);assert.equal(await quota('/unknown'),false);
 current+=60000;assert.equal(await quota('/start'),true);assert.equal(records.get('bookingNextLimits/start').dailyCount,6);
 assert.equal(records.size,3);
});
test('quota refuses an unscoped store and refuses unauthorized writes',async()=>{
 assert.throws(()=>makeDurableQuota({store:{}}));
 const store={productionScope:true,verify:async()=>{throw Error('Denied');},doc:()=>{throw Error('Must not reach document');},runTransaction:()=>{throw Error('Must not transact');}};
 await assert.rejects(makeDurableQuota({store}).quota('/start'),/Denied/);
});
