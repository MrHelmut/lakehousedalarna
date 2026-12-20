import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { BookingFlow,MemoryStore } from './core.mjs';
import { FakeStripe } from './stripe-sandbox.mjs';
import { makeHandler } from './http-api.mjs';

// Local test simulation. No external traffic, real accounts, email or money.
export async function makePreview() {
  const pricing=JSON.parse(await readFile(new URL('./pricing-snapshot.json',import.meta.url)));
  const page=await readFile(new URL('./preview.html',import.meta.url));
  const now=()=>Date.parse('2026-12-20T17:00:00Z');
  const store=new MemoryStore(),stripe=new FakeStripe(now);
  const flow=new BookingFlow({store,stripe,pricing,now,calendar:async()=>({
    coverage_start:'2026-12-20',coverage_end:'2027-12-20',updated_at:new Date(now()).toISOString(),booked_dates:[],blocked_ranges:[]
  })});
  const api=makeHandler({flow,store,ownerAuth:async h=>h.authorization==='Bearer LOCAL-SYNTHETIC-OWNER'?{role:'owner',uid:'synthetic'}:null,
    guestGuard:async()=>true,webhookSecret:'synthetic-local-only'});
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");
    const url=new URL(req.url,'http://127.0.0.1');
    if(req.method==='GET'&&(url.pathname==='/'||url.pathname==='/mock-checkout')){
      res.setHeader('Content-Type','text/html; charset=utf-8');res.end(page);return;
    }
    let raw=Buffer.alloc(0);
    for await(const part of req){raw=Buffer.concat([raw,part]);if(raw.length>32768){res.writeHead(413);res.end();return;}}
    let out;
    if(req.method==='POST'&&url.pathname==='/mock/authorize'){
      try{
        const {session}=JSON.parse(raw);const p=await stripe.authorize(session);await flow.checkoutCompleted(p.bookingId,session);
        out={status:200,body:{status:'pending_review'}};
      }catch{out={status:409,body:{error:'Mock authorization failed'}};}
    }else if(req.method==='POST'&&url.pathname==='/mock/audit'){
      out={status:200,body:{captures:stripe.captures,cancels:stripe.cancels,outbox:[...store.outbox.values()]}};
    }else out=await api({method:req.method,path:url.pathname,headers:req.headers,raw});
    res.writeHead(out.status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(out.body));
  });
  return {server,flow,store,stripe};
}
if(process.argv[1]&&import.meta.url===new URL('file:///'+process.argv[1].replace(/\\/g,'/')).href){
  const {server}=await makePreview();
  server.listen(Number(process.env.PORT)||8765,'127.0.0.1',()=>console.log('Synthetic local preview: http://127.0.0.1:'+server.address().port));
}
