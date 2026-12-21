import test from 'node:test';
import assert from 'node:assert/strict';
import {makeReleaseRouter} from './release-router.mjs';
const origin='https://lakehousedalarna.com',appId='1:123:web:abc123';
function fixture(){const calls=[];const record={id:'synthetic',sessionId:'session',paymentId:'payment',guest:{name:'Synthetic'}};const store={transaction:async f=>f({get:id=>id===record.id?record:null,requests:()=>[record]})};const flow={mode:'test',quote:async()=>({total:10000}),checkoutCompleted:async(...a)=>calls.push(['completed',...a]),reconcileOne:async id=>calls.push(['reconcile',id])};let event={type:'checkout.session.completed',bookingId:record.id,sessionId:'session'};const router=makeReleaseRouter({flow,store,mode:'test',appCheck:{verifyToken:async()=>({appId})},expectedAppId:appId,quota:async()=>true,ownerAuth:async h=>h.authorization==='Bearer synthetic'?{uid:'owner',role:'owner'}:null,ownerGuard:async()=>true,verifyWebhook:(_raw,sig)=>{if(sig!=='synthetic')throw Error();return event;}});return {router,calls,setEvent:e=>event=e};}
const browser=(path,headers={},method='POST',body={})=>({method,path,headers:{origin,'content-type':'application/json',...headers},raw:Buffer.from(JSON.stringify(body))});
test('router restricts CORS, content type, size, method, tokens and sensitive routes',async()=>{
 const {router}=fixture();
 assert.equal((await router(browser('/quote',{origin:'https://elsewhere.invalid'}))).status,403);
 const cors=await router(browser('/quote',{'access-control-request-method':'POST','access-control-request-headers':'Content-Type,X-Firebase-AppCheck'},'OPTIONS'));
 assert.equal(cors.status,204);assert.equal(cors.headers['Access-Control-Allow-Origin'],origin);assert.equal(cors.headers['Access-Control-Allow-Credentials'],undefined);assert.equal(cors.headers['Cache-Control'],'no-store, private');
 assert.equal((await router(browser('/quote',{'access-control-request-method':'POST','access-control-request-headers':'X-Custom'},'OPTIONS'))).status,403);
 assert.equal((await router(browser('/quote',{},'GET'))).status,405);assert.equal((await router(browser('/quote',{'content-type':'text/plain'}))).status,415);
 assert.equal((await router(browser('/quote',{},'POST',{data:'x'.repeat(8192)}))).status,413);
 assert.equal((await router(browser('/quote'))).status,403);assert.equal((await router(browser('/owner/requests'))).status,403);
 assert.equal((await router(browser('/owner/requests',{authorization:'Bearer synthetic'}))).status,200);
 for(const path of ['/expire','/mail','/reconcile','/admin'])assert.equal((await router(browser(path))).status,404);
});
test('verified Stripe events route only to matching records, never expose CORS or public worker',async()=>{
 const {router,calls,setEvent}=fixture(),request=signature=>({method:'POST',path:'/stripe/webhook',headers:{origin,'content-type':'application/json','stripe-signature':signature},raw:Buffer.from('{}')});
 assert.equal((await router(request('bad'))).status,400);assert.equal(calls.length,0);
 const completed=await router(request('synthetic'));assert.equal(completed.status,200);assert.equal(completed.headers['Access-Control-Allow-Origin'],undefined);assert.deepEqual(calls,[['completed','synthetic','session']]);
 setEvent({type:'payment_intent.succeeded',bookingId:'synthetic',paymentId:'wrong'});assert.equal((await router(request('synthetic'))).status,409);assert.equal(calls.length,1);
 setEvent({type:'payment_intent.succeeded',bookingId:'synthetic',paymentId:'payment'});assert.equal((await router(request('synthetic'))).status,200);assert.deepEqual(calls[1],['reconcile','synthetic']);
 setEvent(null);assert.equal((await router(request('synthetic'))).status,200);assert.equal(calls.length,2);
});
