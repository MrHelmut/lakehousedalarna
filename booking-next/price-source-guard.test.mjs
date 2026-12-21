import test from 'node:test';
import assert from 'node:assert/strict';
import {makePriceSourceGuard,sourceHash} from './price-source-guard.mjs';
const price='window.price={price:100};',booking='const price=100;';
const hashes={'pricing-data.js':sourceHash(price),'booking.js':sourceHash(booking)};
test('public price check accepts only exact approved sources without evaluating code',async()=>{
 const calls=[];const guard=makePriceSourceGuard({hashes,fetcher:async(url,o)=>{calls.push(url);assert.equal(o.redirect,'error');assert.equal(o.cache,'no-store');return new Response(url.endsWith('/pricing-data.js')?price+'\r\n':booking+'\n');}});
 await guard();assert.deepEqual(calls,['https://lakehousedalarna.com/pricing-data.js','https://lakehousedalarna.com/booking.js']);
});
test('changed price, failed response, unapproved source or oversized data stops secure quote',async()=>{
 assert.throws(()=>makePriceSourceGuard({hashes:{}}));
 for(const result of [new Response('changed'),new Response('unavailable',{status:503}),new Response('x'.repeat(200001))])await assert.rejects(makePriceSourceGuard({hashes,fetcher:async()=>result})());
});
