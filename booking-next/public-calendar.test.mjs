import test from 'node:test';
import assert from 'node:assert/strict';
import {makeReadOnlyCalendar} from './public-calendar.mjs';
import {assertCalendar} from './core.mjs';
const now=()=>Date.parse('2026-12-20T20:00:00Z');
const site=()=>({coverage_start:'2026-12-20',coverage_end:'2027-12-20',updated_at:'2026-12-20T12:29:00Z',booked_dates:['2027-01-08'],blocked_ranges:[{start:'2027-02-01',end:'2027-02-03',private:'drop'}]});
const row=(start,end,active=true)=>({name:'private id',fields:{start:{stringValue:start},end:{stringValue:end},active:{booleanValue:active},guest:{stringValue:'must not leak'}}});
const response=(body,ok=true)=>({ok,json:async()=>body});
const reader=(s=site(),pages=[{documents:[]}])=>{let i=0;return makeReadOnlyCalendar({now,fetcher:async(url,options)=>{
  assert.equal(options.redirect,'error');
  if(url.startsWith('https://lakehousedalarna.com/'))return response(s);
  assert(url.startsWith('https://firestore.googleapis.com/'));
  return response(pages[i++]);
}});};
test('calendar joins public sources including pagination; strips unrelated fields',async()=>{
  const c=await reader(site(),[{documents:[row('2027-01-15','2027-01-17')],nextPageToken:'next'},{documents:[row('2027-01-18','2027-01-20',false)]}])();
  assert.deepEqual(c.blocked_ranges,[{start:'2027-02-01',end:'2027-02-03'},{start:'2027-01-15',end:'2027-01-17'}]);
  assert(!JSON.stringify(c).includes('private'));
  assert.throws(()=>assertCalendar({arrival:'2027-01-16',departure:'2027-01-18'},c,now()),{code:'unavailable'});
  assert.throws(()=>assertCalendar({arrival:'2027-01-07',departure:'2027-01-09'},c,now()),{code:'unavailable'});
  assert.doesNotThrow(()=>assertCalendar({arrival:'2027-01-17',departure:'2027-01-19'},c,now()));
});
test('stale future malformed calendar and bad owner rows fail closed',async()=>{
 for(const s of [{...site(),updated_at:'2026-12-18T12:00:00Z'},{...site(),updated_at:'2027-12-20T12:00:00Z'},{...site(),booked_dates:['2027-02-30']},{...site(),blocked_ranges:[{}]}])await assert.rejects(reader(s),/Calendar unavailable/);
 await assert.rejects(reader(site(),[{documents:[row('2027-02-30','2027-03-03')]}]),/Calendar unavailable/);
 await assert.rejects(reader(site(),[{documents:[{fields:{}}]}]),/Calendar unavailable/);
 await assert.rejects(reader(site(),[{nextPageToken:'same'},{nextPageToken:'same'}]),/Calendar unavailable/);
});
test('HTTP outage is not interpreted as zero bookings',async()=>{
 const read=makeReadOnlyCalendar({now,fetcher:async()=>response({},false)});
 await assert.rejects(read,/Calendar unavailable/);
});

