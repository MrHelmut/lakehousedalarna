import test from 'node:test';
import assert from 'node:assert/strict';
import { makePreview } from './preview.mjs';
test('HTTP guest-to-owner flow with isolated preview, authorization, approval and confirmation',async(t)=>{
  const {server,store}=await makePreview();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const call=async(path,data={},owner=false)=>{
    const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',...(owner?{authorization:'Bearer LOCAL-SYNTHETIC-OWNER'}:{})},body:JSON.stringify(data)});
    return {status:r.status,body:await r.json()};
  };
  try{
    let page;
    try {page=await fetch(base);} catch(error) {
      if(error.cause?.code==='EACCES'){t.skip('Local loopback blocked by execution sandbox; API tested in-process separately');return;}
      throw error;
    }
    assert.equal(page.status,200);assert.match(await page.text(),/Lokalt test/);
    const data={arrival:'2027-01-07',departure:'2027-01-10',adults:4,children:0,name:'Synthetic',email:'guest@example.invalid',phone:'+4600000',country:'SE',message:'test',termsAccepted:true,language:'sv'};
    const {body:q}=await call('/quote',data);
    const start=await call('/start',{...data,termsVersion:q.termsVersion,expectedTotal:q.total,expectedDeposit:q.deposit});
    assert.equal(start.status,200);assert.match(start.body.url,/mock-checkout/);
    const {id}=start.body, session=new URL(start.body.url,base).searchParams.get('session');
    assert.equal((await call('/owner/requests')).status,403);
    assert.equal((await call('/owner/approve',{id,airbnbChecked:true},true)).status,409);
    assert.equal((await call('/mock/authorize',{session})).body.status,'pending_review');
    assert.equal((await call('/mock/audit')).body.captures,0);
    assert.equal((await call('/owner/approve',{id,airbnbChecked:false},true)).status,403);
    assert.equal((await call('/owner/approve',{id,airbnbChecked:true},true)).body.status,'confirmed');
    assert.equal((await call('/mock/audit')).body.captures,1);
    assert.equal(store.data.get(id).paymentSchedule[1].amount,q.balance);
    assert((await call('/mock/audit')).body.outbox.some(r=>r.kind==='guest_confirmed'));
  }finally{await new Promise(resolve=>server.close(resolve));}
});
