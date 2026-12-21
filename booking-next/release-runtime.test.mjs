import test from 'node:test';
import assert from 'node:assert/strict';
import {makeProductionPaymentRuntime,makeProductionMailRuntime} from './release-runtime.mjs';
const projectId='lake-house-dalarna-cleaning',app={options:{projectId}},fn=()=>{};
const config={releaseEnabled:true,projectId,backendUid:'dummy-backend-uid',mailerUid:'dummy-mailer-uid',ownerUid:'dummy-owner-uid',termsVersion:'lhd-2026-12-21-v1',termsApproved:true,appId:'1:123:web:ae91',webApiKey:'AIza'+ 'a'.repeat(30),stripeKey:'rk_live_SYNTHETIC123',stripeAccount:'acct_SYNTHETIC123',webhookSecret:'whsec_SYNTHETIC123',successUrl:'https://lakehousedalarna.com/booking-return.html',cancelUrl:'https://lakehousedalarna.com/booking-cancel.html',priceHashes:{'pricing-data.js':'a'.repeat(64),'booking.js':'b'.repeat(64)}};
function client(uid,claim){return {db:{app},auth:{app,currentUser:{uid,getIdTokenResult:async()=>({claims:{sub:uid,aud:projectId,[claim]:true}})}},doc:fn,collection:fn,query:fn,where:fn,limit:fn,getDocsFromServer:async()=>({docs:[]}),runTransaction:fn,serverTimestamp:fn};}
const opts={config,client:client(config.backendUid,'booking_backend'),pricing:{nightlyPrices:{}},adminAuth:{verifyIdToken:fn},appCheck:{verifyToken:fn},fetcher:()=>{throw Error('Network forbidden in composition test');}};
test('release composition explicitly gated; no test keys, shared roles, unapproved terms or wrong app/project',()=>{
 for(const change of [{releaseEnabled:false},{projectId:'demo-lhd-booking'},{ownerUid:config.backendUid},{termsApproved:false},{termsVersion:'sandbox-v1'},{appId:'wrong'},{stripeKey:'rk_test_SYNTHETIC123'},{webhookSecret:''}])assert.throws(()=>makeProductionPaymentRuntime({...opts,config:{...config,...change}}));
 assert.throws(()=>makeProductionPaymentRuntime({...opts,client:{...opts.client,db:{app:{options:{projectId:'demo'}}}}}));
});
test('payment router cannot invoke private mail/reconcile or send without verified request',async()=>{
 const r=makeProductionPaymentRuntime(opts);
 const headers={origin:'https://lakehousedalarna.com','content-type':'application/json'};
 for(const path of ['/mail','/reconcile'])assert.equal((await r.router({method:'POST',path,headers,raw:Buffer.from('{}')})).status,404);
 assert.equal((await r.router({method:'POST',path:'/start',headers,raw:Buffer.from('{}')})).status,403);
 assert.equal((await r.router({method:'POST',path:'/stripe/webhook',headers,raw:Buffer.from('{}')})).status,400);
 assert.equal((await r.reconcile({method:'POST',path:'/reconcile',raw:Buffer.from('{"id":"arbitrary"}')})).status,400);
});
test('mail composition has separate identity and rejects payment credentials',async()=>{
 const {stripeKey,webhookSecret,...publicConfig}=config;
 const c={...publicConfig,resendKey:'re_SYNTHETIC12345',ownerInbox:'owner@example.com',replyTo:'owner@example.com'};
 const m={config:c,client:client(config.mailerUid,'booking_mailer'),fetcher:opts.fetcher};
 assert.throws(()=>makeProductionMailRuntime({...m,config:{...c,stripeKey}}));
 assert.throws(()=>makeProductionMailRuntime({...m,config:{...c,webhookSecret}}));
 const runtime=makeProductionMailRuntime(m);await runtime.verify();
 await assert.rejects(makeProductionMailRuntime({...m,client:opts.client}).verify());
 assert.equal((await runtime.worker({method:'POST',path:'/mail',raw:Buffer.from('{"to":"arbitrary@example.com"}')})).status,400);
});
