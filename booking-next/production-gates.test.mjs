import test from 'node:test';
import assert from 'node:assert/strict';
import {gatePublicBooking,makePrivateEndpoint} from './production-gates.mjs';
test('public launch is closed by default; live Stripe events still route for reconciliation',async()=>{
 let called=[];const router=async req=>{called.push(req.path);return {status:200};};
 const closed=gatePublicBooking(router);
 for(const path of ['/quote','/start','/owner/requests','/owner/approve','/owner/decline'])assert.equal((await closed({path})).status,503);
 assert.deepEqual(called,[]);assert.equal((await closed({path:'/stripe/webhook'})).status,200);
 const ownerOnly=gatePublicBooking(router,{ownerEnabled:true});assert.equal((await ownerOnly({path:'/start'})).status,503);assert.equal((await ownerOnly({path:'/owner/requests'})).status,200);
 const launched=gatePublicBooking(router,{guestEnabled:true,ownerEnabled:true});assert.equal((await launched({path:'/start'})).status,200);
 const readOnly=gatePublicBooking(router,{quoteEnabled:true,ownerReadEnabled:true});
 for(const path of ['/quote','/owner/requests','/stripe/webhook'])assert.equal((await readOnly({path})).status,200);
 for(const path of ['/start','/owner/approve','/owner/decline','/owner/unknown'])assert.equal((await readOnly({path})).status,503);
});
test('private endpoints accept only empty JSON object on their exact route',async()=>{
 let count=0;const handler=makePrivateEndpoint({path:'/preflight',run:async()=>{count++;return {status:200,body:{verified:true}};}});
 for(const req of [{method:'GET',path:'/preflight',rawBody:Buffer.from('{}')},{method:'POST',path:'/start',rawBody:Buffer.from('{}')}])assert.equal((await handler(req)).status,404);
 for(const body of ['null','[]','{"email":"example@example.com"}','x',' '.repeat(65)])assert.equal((await handler({method:'POST',path:'/preflight',rawBody:Buffer.from(body)})).status,400);
 assert.equal(count,0);assert.equal((await handler({method:'POST',path:'/preflight',rawBody:Buffer.from('{}')})).status,200);assert.equal(count,1);
});
