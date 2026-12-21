// Release-candidate read-only calendar reader. No live booking writes or credentials.
// The endpoints are the same public sources the current website reads.
const SITE='https://lakehousedalarna.com/availability.json';
const OWNER='https://firestore.googleapis.com/v1/projects/lake-house-dalarna-cleaning/databases/(default)/documents/ownerAvailability';
const DAY=86400000;
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const validRange=(start,end)=>validDate(start)&&validDate(end)&&start<end&&Date.parse(end)-Date.parse(start)<=730*DAY;
const invalid=()=>{throw Error('Calendar unavailable; do not take a payment reservation');};
export function makeReadOnlyCalendar({fetcher=fetch,now=()=>Date.now(),ownerAvailabilityInTransaction=false}={}){
  async function get(url){
    const r=await fetcher(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Accept:'application/json'}});
    if(!r.ok)invalid();
    return r.json();
  }
  return async()=>{
    const c=await get(SITE+'?v='+now());
    if(!c||!validRange(c.coverage_start,c.coverage_end)||!Number.isFinite(Date.parse(c.updated_at))||
       Date.parse(c.updated_at)<now()-DAY||Date.parse(c.updated_at)>now()+300000||
       !Array.isArray(c.booked_dates)||c.booked_dates.length>730||!c.booked_dates.every(validDate)||
       !Array.isArray(c.blocked_ranges)||c.blocked_ranges.length>730||
       !c.blocked_ranges.every(r=>r&&validRange(r.start,r.end)))invalid();
    const blocked_ranges=c.blocked_ranges.map(r=>({start:r.start,end:r.end}));
    // The production candidate reads ownerAvailability under its shared lock.
    // Do not count its own reservation a second time during owner approval.
    if(ownerAvailabilityInTransaction===true)return {coverage_start:c.coverage_start,coverage_end:c.coverage_end,updated_at:c.updated_at,booked_dates:[...new Set(c.booked_dates)],blocked_ranges};
    const visited=new Set();let token='';
    do{
      if(visited.size>=20||visited.has(token))invalid();
      visited.add(token);
      const page=await get(OWNER+'?pageSize=100'+(token?'&pageToken='+encodeURIComponent(token):''));
      if(!page||typeof page!=='object'||Array.isArray(page)||
         (page.documents!==undefined&&!Array.isArray(page.documents))||
         (page.documents||[]).length>100)invalid();
      for(const doc of page.documents||[]){
        const f=doc?.fields;
        if(typeof f?.active?.booleanValue!=='boolean')invalid();
        if(!f.active.booleanValue)continue;
        const start=f.start?.stringValue,end=f.end?.stringValue;
        if(!validRange(start,end))invalid();
        blocked_ranges.push({start,end});
      }
      if(page.nextPageToken!==undefined&&(typeof page.nextPageToken!=='string'||page.nextPageToken.length>4096))invalid();
      token=page.nextPageToken||'';
    }while(token);
    // Never return identifiers, addresses, names or metadata from either source.
    return {coverage_start:c.coverage_start,coverage_end:c.coverage_end,updated_at:c.updated_at,
      booked_dates:[...new Set(c.booked_dates)],blocked_ranges};
  };
}

