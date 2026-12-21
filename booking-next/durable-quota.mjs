// Production candidate only. No IP addresses, names, card data or identifiers
// are kept. Fixed documents separately limit public quotes, starts and owners.
// Every reservation uses a Firestore transaction, shared across instances.
const DAY=86400000,MINUTE=60000;
const limits=Object.freeze({quote:Object.freeze({minute:60,day:2000}),start:Object.freeze({minute:5,day:50}),owner:Object.freeze({minute:30,day:600})});
const fields=['dayStart','minuteStart','dailyCount','minuteCount'];
const aligned=(v,unit)=>Number.isSafeInteger(v)&&v>=0&&v%unit===0;
function valid(old){return old&&Object.keys(old).length===fields.length&&fields.every(k=>Object.hasOwn(old,k))&&aligned(old.dayStart,DAY)&&aligned(old.minuteStart,MINUTE)&&old.minuteStart>=old.dayStart&&old.minuteStart<old.dayStart+DAY&&Number.isSafeInteger(old.dailyCount)&&old.dailyCount>0&&Number.isSafeInteger(old.minuteCount)&&old.minuteCount>0&&old.minuteCount<=old.dailyCount;}
export function nextQuota(old,key,now){
 if(!Object.hasOwn(limits,key)||!Number.isSafeInteger(now)||now<0)throw Error('Quota unavailable');
 const dayStart=Math.floor(now/DAY)*DAY,minuteStart=Math.floor(now/MINUTE)*MINUTE;
 if(old!==null&&(!valid(old)||old.dayStart>dayStart||old.minuteStart>minuteStart))throw Error('Quota state unavailable');
 const dailyCount=old?.dayStart===dayStart?old.dailyCount+1:1,minuteCount=old?.minuteStart===minuteStart?old.minuteCount+1:1;
 if(dailyCount>limits[key].day||minuteCount>limits[key].minute)return null;
 return {dayStart,minuteStart,dailyCount,minuteCount};
}
export function makeDurableQuota({store,now=()=>Date.now()}){
 if(store?.productionScope!==true||typeof store.verify!=='function'||typeof store.doc!=='function'||typeof store.runTransaction!=='function')throw Error('Explicit scoped quota store required');
 const reserve=async key=>{
  await store.verify();
  return store.runTransaction(store.db,async tx=>{
   await store.verify();
   const ref=store.doc(store.db,'bookingNextLimits',key),snap=await tx.get(ref);
   const next=nextQuota(snap.exists()?snap.data():null,key,now());
   if(!next)return false;
   tx.set(ref,next);return true;
  });
 };
 return {quota:path=>path==='/quote'?reserve('quote'):path==='/start'?reserve('start'):false,ownerGuard:()=>reserve('owner')};
}
