const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const root=process.argv[2]||require('path').resolve(__dirname,'..');
const code=fs.readFileSync(require('path').join(root,'analytics-consent.js'),'utf8'),KEY='lakehouse-consent-v1',ID='G-MN82629B7R';
function page({saved,lang='sv',path='/sv/',storageFails=false,excluded=false,session=new Map(),search='?email=secret%40example.com&utm_source=instagram&utm_medium=social',referrer='https://www.google.com/search?q=private'}={}){
 const writes=[],scripts=[],listeners={},winListeners={},elements=[],store=new Map(saved?[[KEY,saved]]:[]);
 if(excluded)store.set('lakehouse-analytics-excluded','1');
 class Element{constructor(tag){this.tagName=tag.toUpperCase();this.dataset={};this.hidden=false;this.classList={contains:()=>false};elements.push(this);}setAttribute(){}append(...x){}prepend(){}focus(){}scrollIntoView(){}getBoundingClientRect(){return {bottom:this.hidden?0:100}}querySelector(){return new Element('button')}closest(sel){return sel==='button,a'?this:null}hasAttribute(a){return a==='data-cookie-settings'&&this.settings}addEventListener(){} }
 const doc={readyState:'complete',documentElement:{lang,style:{setProperty(){}}},body:new Element('body'),head:{appendChild:x=>scripts.push(x.src)},activeElement:null,referrer,getElementById:()=>null,createElement:t=>new Element(t),querySelector:()=>new Element('footer'),querySelectorAll:()=>[],addEventListener:(n,f)=>listeners[n]=f};
 Object.defineProperty(doc,'cookie',{get:()=> '_ga=existing; _ga_MN82629B7R=test; other=keep',set:v=>writes.push(v)});
 const window={dispatchEvent(e){winListeners[e.type]?.(e)},history:{replaceState(){}},addEventListener:(n,f)=>winListeners[n]=f};
 const ctx={window,document:doc,location:{pathname:path,origin:'https://lakehousedalarna.com',hostname:'lakehousedalarna.com',href:'https://lakehousedalarna.com'+path+search,search},localStorage:{getItem:k=>{if(storageFails)throw Error();return store.get(k)},setItem:(k,v)=>{if(storageFails)throw Error();store.set(k,v)}},sessionStorage:{getItem:k=>session.get(k),setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)},URL,URLSearchParams,Date,Event,ResizeObserver:class{observe(){}}};
 vm.runInNewContext(code,ctx);
 const click=(choice,url)=>{const e=new Element(url?'a':'button');if(url)e.href=url;else e.dataset.choice=choice;listeners.click({target:e});};
 return {window,doc,writes,scripts,store,click,winListeners,elements};
}
let p=page();assert.equal(p.scripts.length,0);assert(p.writes.every(x=>x.includes('Max-Age=0')));
p.click('declined');assert.equal(p.scripts.length,0);assert.equal(JSON.parse(p.store.get(KEY)).choice,'declined');
p=page({saved:p.store.get(KEY),lang:'de',path:'/de/'});assert.equal(p.scripts.length,0);assert(p.elements.some(e=>e.innerHTML?.includes('Ablehnen')));
p.click('accepted');assert.equal(p.scripts.length,1);assert.equal(p.window['ga-disable-'+ID],false);
let config=p.window.dataLayer.find(x=>x[0]==='config')[2];assert(!config.page_location.includes('?'));assert(!config.page_referrer.includes('private'));assert.equal(config.campaign_source,'instagram');assert.equal(config.cookie_update,false);
for(const [url,event] of [['/de/buchen/','booking_click'],['https://airbnb.com/h/solsidan-dalarna','airbnb_click'],['https://airbnb.se/rooms/123','airbnb_click'],['https://wa.me/123?text=private','click_whatsapp'],['mailto:private@example.com?body=secret','contact_click']]){p.click(null,new URL(url,'https://lakehousedalarna.com').href);assert.equal(p.window.dataLayer.at(-1)[1],event);assert(!JSON.stringify(p.window.dataLayer.at(-1)).includes('private'));}
p.click('accepted');assert.equal(p.scripts.length,1);
p.click('declined');assert.equal(p.window['ga-disable-'+ID],true);let count=p.window.dataLayer.length;p.click(null,'https://airbnb.com/h/example');assert.equal(p.window.dataLayer.length,count);
assert(p.writes.every(x=>!x.startsWith('other=')));
p=page({saved:JSON.stringify({version:1,choice:'accepted',time:Date.now()-181*86400000})});assert.equal(p.scripts.length,0);
p=page({saved:JSON.stringify({version:1,choice:'accepted',time:Date.now()})});assert.equal(p.scripts.length,1);assert.equal(p.window.dataLayer[0][1],'default');assert.equal(p.window.dataLayer[0][2].analytics_storage,'denied');assert.equal(p.window.dataLayer[1][2].ad_storage,'denied');
p=page({saved:'invalid'});assert.equal(p.scripts.length,0);
p=page({storageFails:true});assert.equal(p.scripts.length,0);p.click('accepted');assert.equal(p.scripts.length,1);
p=page({path:'/'});assert.equal(p.scripts.length,0);
console.log('PASS: default/decline blocking, persistence, expiry, invalid storage, consent order, single tag, all click events, no contact/query data, revocation, language, redirect exclusion. Uses simulated DOM; live Google receipt tested separately.');

p=page();let before=p.window.dataLayer.length;
p.winListeners['lakehouse-booking-start']();p.winListeners['lakehouse-booking-submit']();
assert.equal(p.window.dataLayer.length,before);
p.click('accepted');
p.winListeners['lakehouse-booking-start']();assert.equal(p.window.dataLayer.at(-1)[1],'start_booking_request');
p.winListeners['lakehouse-booking-submit']();assert.equal(p.window.dataLayer.at(-1)[1],'booking_request_email_handoff');
assert.equal(p.window.dataLayer.at(-1)[2].delivery_status,'handoff');
p.click(null,'https://lakehousedalarna.com/en/booking/');
p.click(null,'https://airbnb.com/h/solsidan-dalarna');
for(const event of ['click_check_availability','click_airbnb','booking_click','airbnb_click'])assert(p.window.dataLayer.some(x=>x[0]==='event'&&x[1]===event));
console.log('PASS: new funnel events preserve legacy events, consent and explicit email handoff status.');

p.winListeners['lakehouse-booking-received']();assert.equal(p.window.dataLayer.at(-1)[1],'submit_booking_request');assert.equal(p.window.dataLayer.at(-1)[2].delivery_status,'received');

let whatsappBefore=p.window.dataLayer.filter(x=>x[0]==='event'&&x[1]==='click_whatsapp').length;
p.click(null,'https://wa.me/46703021094');
assert.equal(p.window.dataLayer.filter(x=>x[0]==='event'&&x[1]==='click_whatsapp').length,whatsappBefore+1);
assert(!p.window.dataLayer.some(x=>x[0]==='event'&&x[1]==='whatsapp_click'));
console.log('PASS: one canonical click_whatsapp event per click, no duplicate WhatsApp alias.');

const accepted=JSON.stringify({version:1,choice:'accepted',time:Date.now()});
p=page({saved:accepted,excluded:true});assert.equal(p.scripts.length,0);
p.winListeners['lakehouse-booking-received']();assert(!p.window.dataLayer.some(x=>x[0]==='event'));
p=page({saved:accepted,search:'?analytics=off'});assert.equal(p.scripts.length,0);assert.equal(p.store.get('lakehouse-analytics-excluded'),'1');
p=page({saved:accepted,excluded:true,search:'?analytics=on'});assert.equal(p.scripts.length,1);
p=page({saved:accepted,referrer:'https://lakehousedalarna.com/',search:'?_lh_ref=https%3A%2F%2Fwww.google.com%2F'});
assert.equal(p.window.dataLayer.find(x=>x[0]==='config')[2].page_referrer,'https://www.google.com/');
p=page({saved:accepted,referrer:'https://other.example/',search:'?_lh_ref=https%3A%2F%2Fwww.google.com%2F'});
assert.equal(p.window.dataLayer.find(x=>x[0]==='config')[2].page_referrer,'https://other.example/');
p=page({saved:accepted});p.store.set('lakehouse-analytics-excluded','1');p.winListeners.storage({key:'lakehouse-analytics-excluded',newValue:'1'});assert.equal(p.window['ga-disable-'+ID],true);
console.log('PASS: internal browser exclusion, reversal, cross-tab exclusion and redirect attribution.');
const redirect=fs.readFileSync(require('path').join(root,'seo.js'),'utf8');let dest;
vm.runInNewContext(redirect,{document:{documentElement:{dataset:{}},referrer:'https://www.google.com/search?q=private'},location:{pathname:'/',origin:'https://lakehousedalarna.com',search:'?utm_source=instagram&utm_medium=social',hash:'',replace:v=>dest=v},URL,URLSearchParams});
assert(dest.startsWith('/en/?'));assert(dest.includes('utm_source=instagram'));assert(dest.includes('_lh_ref='));assert(!dest.includes('private'));
console.log('PASS: redirect preserves campaign and sanitized external origin.');

for(const [search,expected] of [
 ['?utm_source=dalarna.nu&utm_medium=paid_referral&utm_campaign=foretagspresentation_2026&utm_content=artikel',{campaign_source:'dalarna.nu',campaign_medium:'paid_referral',campaign_name:'foretagspresentation_2026',campaign_content:'artikel'}],
 ['?utm_source=facebook&utm_medium=social&utm_campaign=dalarna_nu',{campaign_source:'facebook',campaign_medium:'social',campaign_name:'dalarna_nu'}],
 ['?utm_source=facebook.com&utm_medium=paid_social&utm_campaign=skivm_2027_muenchen',{campaign_source:'facebook.com',campaign_medium:'paid_social',campaign_name:'skivm_2027_muenchen'}]
]) {
 p=page({search});assert.equal(p.scripts.length,0);p.click('accepted');
 const c=p.window.dataLayer.find(x=>x[0]==='config')[2];
 for(const [key,value] of Object.entries(expected))assert.equal(c[key],value);
 assert.equal(c.page_location,'https://lakehousedalarna.com/sv/');
 p=page({search,saved:accepted});assert.equal(p.window.dataLayer.find(x=>x[0]==='config')[2].campaign_name,expected.campaign_name);
 vm.runInNewContext(redirect,{document:{documentElement:{dataset:{}},referrer:''},location:{pathname:'/',origin:'https://lakehousedalarna.com',search,hash:'',replace:v=>dest=v},URL,URLSearchParams});
 assert(dest.includes(search.slice(1)));
}
p=page({saved:accepted,search:'?utm_source=private%40example.com&utm_medium=secret&utm_campaign=private%40example.com&utm_content=secret&email=private%40example.com'});
config=p.window.dataLayer.find(x=>x[0]==='config')[2];
assert(!JSON.stringify(config).includes('private'));assert(!JSON.stringify(config).includes('secret'));
console.log('PASS: Dalarna article and Facebook campaign attribution, consent, redirect and query privacy.');

for(const [lang,path] of [['sv','/sv/skidsemester-dalarna/'],['nl','/nl/skivakantie-zweden/']]) {
 const search='?utm_source=facebook&utm_medium=social&utm_campaign=vinter_2027_januari&utm_content=facebook_inlagg&email=private%40example.com';
 p=page({lang,path,search});assert.equal(p.scripts.length,0);
 p.click('declined');assert.equal(p.scripts.length,0);
 p.click('accepted');
 const c=p.window.dataLayer.find(x=>x[0]==='config')[2];
 assert.equal(c.campaign_name,'vinter_2027_januari');
 assert.equal(c.campaign_source,'facebook');assert.equal(c.campaign_medium,'social');
 assert.equal(c.campaign_content,'facebook_inlagg');assert.equal(c.site_language,lang);
 assert.equal(c.page_location,'https://lakehousedalarna.com'+path);
 assert(!JSON.stringify(c).includes('private'));
 p.click(null,'https://lakehousedalarna.com'+(lang==='sv'?'/sv/boka/':'/nl/boeken/'));
 assert(p.window.dataLayer.some(x=>x[0]==='event'&&x[1]==='click_check_availability'));
 p=page({lang,path,search,saved:accepted,excluded:true});assert.equal(p.scripts.length,0);
}
console.log('PASS: Swedish/Dutch winter links, consent, language, booking clicks, private query stripping and internal exclusion.');

for(const lang of ['sv','en','de','nl']) {
 p=page({lang});
 const send=()=>{const e={detail:{params:{calendar_month:'2027-07',calendar_status:'no_available_nights',available_nights:0,unavailable_nights:31,unknown_nights:0,bookable_arrivals:0,arrival_date:'2027-07-12',departure_date:'2027-07-18',stay_nights:6,guest_email:'private@example.com',message:'secret'},sent:false}};p.winListeners['lakehouse-calendar-month-viewed'](e);return e;};
 let e=send();assert.equal(e.detail.sent,false);
 p.click('accepted');e=send();assert.equal(e.detail.sent,true);
 const data=p.window.dataLayer.at(-1);assert.equal(data[1],'view_calendar_month');assert.equal(data[2].site_language,lang);assert.equal(data[2].calendar_month,'2027-07');assert.equal(data[2].unavailable_nights,31);assert(!JSON.stringify(data).includes('secret'));assert(!JSON.stringify(data).includes('private'));
 for(const [event,name] of [['lakehouse-calendar-date-selected','select_calendar_date'],['lakehouse-booking-dates-selected','select_booking_dates']]) {p.winListeners[event](e);assert.equal(p.window.dataLayer.at(-1)[1],name);}
 p.click('declined');assert.equal(send().detail.sent,false);
 p=page({lang,saved:accepted,excluded:true});assert.equal(send().detail.sent,false);
}
console.log('PASS: calendar payloads in all four languages, explicit allowlist, consent required/revoked and internal traffic exclusion.');

p=page({lang:'sv',saved:accepted});p.doc.documentElement.dataset={staticLanguage:'de'};p.winListeners['lakehouse-calendar-month-viewed']({detail:{params:{calendar_month:'2027-07'}}});assert.equal(p.window.dataLayer.at(-1)[2].site_language,'de');console.log('PASS: static site language survives browser translation.');

// AI sources: canonical host, explicit UTM or known referrer, approved medium, no query or private data.
for (const [source,referrer,expected] of [
 ['chatgpt.com','', 'chatgpt.com'],['ChatGPT','', 'chatgpt.com'],['','https://chatgpt.com/c/private','chatgpt.com'],
 ['perplexity','', 'perplexity.ai'],['','https://www.perplexity.ai/search/private','perplexity.ai'],
 ['copilot.microsoft.com','', 'copilot.microsoft.com'],['','https://copilot.microsoft.com/chats/private','copilot.microsoft.com'],
 ['gemini','', 'gemini.google.com'],['','https://gemini.google.com/app/private','gemini.google.com'],
 ['claude.ai','', 'claude.ai'],['','https://claude.ai/chat/private','claude.ai']
]) {
 const search=source?'?utm_source='+encodeURIComponent(source)+'&email=private%40example.com':'?email=private%40example.com';
 p=page({search,referrer});assert.equal(p.scripts.length,0);p.click('accepted');
 const cfg=p.window.dataLayer.find(x=>x[0]==='config')[2];
 assert.equal(cfg.campaign_source,expected);assert.equal(cfg.campaign_medium,'referral');
 assert(!JSON.stringify(cfg).includes('private'));assert.equal(cfg.page_location,'https://lakehousedalarna.com/sv/');
 p=page({search,referrer,saved:accepted,excluded:true});assert.equal(p.scripts.length,0);
}
p=page({saved:accepted,referrer:'https://chatgpt.com.evil.example/a',search:'?utm_source=__proto__'});
assert.equal(p.window.dataLayer.find(x=>x[0]==='config')[2].campaign_source,undefined);
p=page({saved:accepted,referrer:'https://gemini.google.com/app/123',search:'?utm_source=google&utm_medium=organic'});
assert.equal(p.window.dataLayer.find(x=>x[0]==='config')[2].campaign_source,'google');
p=page({saved:accepted,referrer:'https://lakehousedalarna.com/',search:'?_lh_ref=https%3A%2F%2Fchatgpt.com%2F'});
assert.equal(p.window.dataLayer.find(x=>x[0]==='config')[2].campaign_source,'chatgpt.com');
console.log('PASS: identifiable AI referral attribution, privacy, explicit campaign precedence and internal exclusion.');

// January Meta ad labels: identical to the already live ad URL parameters.
for(const city of ['gavle','vasteras']){
 const campaignSession=new Map(),search='?utm_source=meta&utm_medium=paid_social&utm_campaign=januari_2027&utm_content='+city+'&email=private%40example.com';
 p=page({path:'/sv/boka/',search,session:campaignSession,referrer:'https://l.facebook.com/'});
 assert.equal(p.scripts.length,0);assert.equal(campaignSession.size,0);
 p.click('accepted');const cfg=p.window.dataLayer.find(x=>x[0]==='config')[2];
 assert.equal(cfg.campaign_source,'meta');assert.equal(cfg.campaign_medium,'paid_social');assert.equal(cfg.campaign_name,'januari_2027');assert.equal(cfg.campaign_content,city);assert.equal(cfg.campaign_city,city);assert(!JSON.stringify(cfg).includes('private'));
 assert(p.window.dataLayer.some(x=>x[1]==='booking_page_viewed'&&x[2].campaign_city===city));
 for(const [type,name] of [['lakehouse-booking-price-displayed','booking_price_displayed'],['lakehouse-booking-details-viewed','booking_details_viewed'],['lakehouse-booking-review-viewed','booking_review_viewed'],['lakehouse-booking-request-attempt','booking_request_attempt'],['lakehouse-booking-request-failed','booking_request_failed'],['lakehouse-payment-quote-failed','booking_quote_failed'],['lakehouse-payment-terms-accepted','booking_terms_accepted'],['lakehouse-payment-checkout-attempt','booking_checkout_attempt'],['lakehouse-payment-checkout-failed','booking_checkout_failed']]){
  const event={detail:{sent:false,params:{email:'private@example.com'}}};p.winListeners[type](event);
  assert(event.detail.sent);const entry=p.window.dataLayer.at(-1);assert.equal(entry[1],name);assert.equal(entry[2].campaign_city,city);assert(!JSON.stringify(entry).includes('private'));
 }
 p=page({saved:accepted,path:'/booking-next/booking-return.html',search:'',session:campaignSession,referrer:'https://checkout.stripe.com/'});
 p.winListeners['lakehouse-payment-returned']({detail:{}});assert.equal(p.window.dataLayer.at(-1)[2].campaign_city,city);
 p.click('declined');assert.equal(campaignSession.size,0);
}
p=page({saved:accepted,search:'?utm_source=meta&utm_medium=paid_social&utm_campaign=januari_2027&utm_content=private%40example.com'});
assert.equal(p.window.dataLayer.find(x=>x[0]==='config')[2].campaign_content,undefined);
assert(!JSON.stringify(p.window.dataLayer).includes('private'));
console.log('PASS: both live ad labels, consented campaign attribution, checkout return, opt-out and privacy allowlist.');
