// Production composition candidate. Nothing is enabled implicitly; never
// import this from the isolated Firebase test deployment.
import {BookingFlow} from './core.mjs';
import {ScopedCalendarStore} from './scoped-calendar-store.mjs';
import {ScopedMailStore} from './scoped-mail-store.mjs';
import {StripeLiveCandidate,verifyLiveBookingWebhook} from './stripe-live-candidate.mjs';
import {makeReadOnlyCalendar} from './public-calendar.mjs';
import {makePriceSourceGuard} from './price-source-guard.mjs';
import {makeDurableQuota} from './durable-quota.mjs';
import {makeVerifiedOwnerAuth} from './owner-auth.mjs';
import {makeReleaseRouter} from './release-router.mjs';
import {makeLiveReconcileWorker} from './live-reconcile-worker.mjs';
import {makeLiveMailCandidate,makeLiveMailWorker} from './live-mail-candidate.mjs';
const project='lake-house-dalarna-cleaning';
const idOk=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{10,128}$/.test(s)&&!s.includes('NOT_SET');
const verifiedMethods=Object.freeze(['card','klarna','paypal']);
function scope(c){if(c?.releaseEnabled!==true||c.projectId!==project||!idOk(c.backendUid)||!idOk(c.mailerUid)||!idOk(c.ownerUid)||new Set([c.backendUid,c.mailerUid,c.ownerUid]).size!==3)throw Error('Explicit verified production configuration required');}
export function makeProductionPaymentRuntime({config,client,adminAuth,appCheck,pricing,fetcher=fetch,now=()=>Date.now()}){
 scope(config);
 if(!/^lhd-\d{4}-\d{2}-\d{2}-v\d+$/.test(config.termsVersion||'')||!/^1:\d+:web:[a-f0-9]+$/i.test(config.appId||'')||!/^whsec_[A-Za-z0-9]+$/.test(config.webhookSecret||'')||!pricing?.nightlyPrices||!config.termsApproved||config.termsApproved!==true)throw Error('Reviewed terms, app, prices and webhook required');
 const store=new ScopedCalendarStore({...client,expectedUid:config.backendUid});
 const stripe=new StripeLiveCandidate({key:config.stripeKey,accountId:config.stripeAccount,successUrl:config.successUrl,cancelUrl:config.cancelUrl,verifiedMethods,releaseEnabled:true,fetcher});
 const priceGuard=makePriceSourceGuard({hashes:config.priceHashes,fetcher});
 const calendar=makeReadOnlyCalendar({fetcher,now,ownerAvailabilityInTransaction:true});
 const flow=new BookingFlow({store,stripe,pricing,calendar,priceGuard,now,termsVersion:config.termsVersion,mode:'live',releaseEnabled:true});
 const {quota,ownerGuard}=makeDurableQuota({store,now});
 const ownerAuth=makeVerifiedOwnerAuth({auth:adminAuth,expectedUid:config.ownerUid,webApiKey:config.webApiKey,fetcher,now});
 const verifyWebhook=(raw,header)=>verifyLiveBookingWebhook(raw,header,config.webhookSecret,config.stripeAccount,now());
 const router=makeReleaseRouter({flow,store,appCheck,expectedAppId:config.appId,quota,ownerAuth,ownerGuard,mode:'live',verifyWebhook});
 return {router,reconcile:makeLiveReconcileWorker({flow,store,now}),verify:async()=>{await store.verify();await stripe.verifyAccount();await priceGuard();await calendar();await store.transaction(tx=>{tx.requests();tx.external();});}};
}
// Separate process and identity, never supplied a Stripe key or webhook secret.
export function makeProductionMailRuntime({config,client,fetcher=fetch,now=()=>Date.now()}){
 scope(config);
 if(config.stripeKey||config.webhookSecret)throw Error('Payment credentials forbidden in mail runtime');
 const store=new ScopedMailStore({...client,expectedUid:config.mailerUid});
 const mailer=makeLiveMailCandidate({key:config.resendKey,ownerInbox:config.ownerInbox,replyTo:config.replyTo,releaseEnabled:true,fetcher,now});
 return {worker:makeLiveMailWorker({store,mailer,now}),verify:async()=>{await store.verify();await store.queuedKeys();}};
}
