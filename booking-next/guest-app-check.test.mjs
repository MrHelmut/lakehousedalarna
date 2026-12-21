import test from 'node:test';
import assert from 'node:assert/strict';
import {makeGuestTokenProvider} from './guest-app-check.mjs';
const webConfig={projectId:'lake-house-dalarna-cleaning',appId:'1:41899399161:web:abcd1234',apiKey:'AIza'+'a'.repeat(30)},siteKey='6L'+'b'.repeat(30),origin='https://lakehousedalarna.com';
test('App Check is lazy, bound to correct project and origin, and requests cached token without eager refresh',async()=>{
 let loaded=0,init=0,calls=0;
 const make=()=>makeGuestTokenProvider({webConfig,siteKey,origin,provider:'enterprise',loadApp:async()=>{loaded++;return {getApps:()=>[],initializeApp:()=>({})};},loadAppCheck:async()=>({ReCaptchaEnterpriseProvider:class{constructor(k){assert.equal(k,siteKey);}},initializeAppCheck:(a,c)=>{init++;assert.equal(c.isTokenAutoRefreshEnabled,false);return {};},getToken:async(a,refresh)=>{calls++;assert.equal(refresh,false);return {token:'abc.def.ghi'};}})});
 const token=make();assert.equal(loaded,0);assert.deepEqual(await Promise.all([token(),token()]),['abc.def.ghi','abc.def.ghi']);assert.equal(loaded,1);assert.equal(init,1);assert.equal(calls,2);
});
test('App Check refuses wrong app, site key, or origin',()=>{for(const cfg of [{origin:'https://example.com'},{siteKey:'debug'},{provider:'custom'},{webConfig:{...webConfig,projectId:'wrong'}}])assert.throws(()=>makeGuestTokenProvider({webConfig,siteKey,origin,provider:'enterprise',...cfg}));});
