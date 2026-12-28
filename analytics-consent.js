/* Lake House Dalarna: basic consent mode. No Google script before opt-in. */
(() => {
  'use strict';
  if (window.lakeConsent) return;
  if (/^\/(?:index\.html|house\.html|booking\.html)?$/.test(location.pathname)) return;
  const ID = 'G-MN82629B7R', KEY = 'lakehouse-consent-v2', AGE = 180 * 86400000;
  const INTERNAL='lakehouse-analytics-excluded';
  const CITY_KEY='lakehouse-campaign-city-v1', CITY_AGE=2*60*60*1000;
  const approvedCity=value=>['gavle','vasteras'].includes(value)?value:'';
  let campaignCity='';
  function clearCity(){campaignCity='';try{sessionStorage.removeItem(CITY_KEY);}catch{}}
  function rememberCity(){
    const source=query.get('utm_source'), medium=query.get('utm_medium'), name=query.get('utm_campaign');
    if(name==='januari_2027'&&source==='meta'&&medium==='paid_social'){
      campaignCity=approvedCity(query.get('utm_content'));
      try{if(campaignCity)sessionStorage.setItem(CITY_KEY,JSON.stringify({city:campaignCity,time:Date.now()}));else sessionStorage.removeItem(CITY_KEY);}catch{}
      return;
    }
    if(source||medium||name){clearCity();return;}
    try{const origin=new URL(referrer).origin;if(origin!==location.origin&&origin!=='https://checkout.stripe.com'){clearCity();return;}}catch{}
    try{const item=JSON.parse(sessionStorage.getItem(CITY_KEY)||'null');if(item&&item.time<=Date.now()&&Date.now()-item.time<CITY_AGE)campaignCity=approvedCity(item.city);else clearCity();}catch{}
  }
  const query=new URLSearchParams(location.search);
  let excluded=false, exclusionSaved=true;
  try {
    if(['off','on'].includes(query.get('analytics')))localStorage.setItem(INTERNAL,query.get('analytics')==='off'?'1':'0');
    excluded=localStorage.getItem(INTERNAL)==='1';
  } catch {exclusionSaved=false;excluded=query.get('analytics')==='off';}
  let referrer='';
  try {
    const direct=new URL(document.referrer);
    referrer=direct.origin+'/';
    if(direct.origin===location.origin && query.has('_lh_ref')) {
      const original=new URL(query.get('_lh_ref'));
      if(/^https?:$/.test(original.protocol)&&original.origin!==location.origin)referrer=original.origin+'/';
    }
  }catch{}
  // Remove the redirect marker from the address before any Google tag can run.
  if(query.has('_lh_ref')) {
    const clean=new URL(location.href);clean.searchParams.delete('_lh_ref');
    window.history.replaceState(null,'',clean.pathname+clean.search+clean.hash);
  }
  const isExcluded=()=>{try{return localStorage.getItem(INTERNAL)==='1'||excluded;}catch{return excluded;}};
  const denied = {analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'};
  const words = {
    fr: {"title": "Votre confidentialité", "text": "Avec votre accord, Google Analytics mesure les visites et les réservations directes confirmées pour améliorer notre site et nos campagnes.", "accept": "Accepter", "decline": "Refuser", "settings": "Paramètres des cookies", "policy": "Confidentialité et cookies", "close": "Fermer", "mapTitle": "Découvrir le lac Rogsjön", "map": "Afficher la carte", "mapText": "Google reçoit votre adresse IP et peut utiliser des cookies lorsque vous ouvrez la carte.", "mapOff": "Masquer la carte Google"},
    nl: {"title": "Uw privacy", "text": "Met uw toestemming meet Google Analytics bezoeken en bevestigde directe boekingen om onze website en campagnes te verbeteren.", "accept": "Accepteren", "decline": "Weigeren", "settings": "Cookie-instellingen", "policy": "Privacy en cookies", "close": "Sluiten", "mapTitle": "Ontdek het Rogsjönmeer", "map": "Kaart tonen", "mapText": "Google ontvangt uw IP-adres en kan cookies gebruiken wanneer u de kaart opent.", "mapOff": "Google-kaart verbergen"},
    en: {title:'Your privacy',text:'With your consent, Google Analytics measures visits and confirmed direct bookings to improve our website and campaigns.',accept:'Accept',decline:'Decline',settings:'Cookie settings',policy:'Privacy & cookies',close:'Close',mapTitle:'Discover Lake Rogsjön',map:'Show map',mapText:'Google receives your IP address and may use cookies when you open the map.',mapOff:'Hide Google map'},
    sv: {title:'Din integritet',text:'Med ditt samtycke mäter Google Analytics besök och bekräftade direktbokningar för att förbättra webbplatsen och våra kampanjer.',accept:'Acceptera',decline:'Neka',settings:'Cookieinställningar',policy:'Integritet & cookies',close:'Stäng',mapTitle:'Upptäck Rogsjön',map:'Visa karta',mapText:'Google tar emot din IP-adress och kan använda cookies när du öppnar kartan.',mapOff:'Dölj Google-kartan'},
    de: {title:'Ihre Privatsphäre',text:'Mit Ihrer Einwilligung misst Google Analytics Besuche und bestätigte Direktbuchungen, um unsere Website und Kampagnen zu verbessern.',accept:'Akzeptieren',decline:'Ablehnen',settings:'Cookie-Einstellungen',policy:'Datenschutz & Cookies',close:'Schließen',mapTitle:'Entdecken Sie den Rogsjön',map:'Karte anzeigen',mapText:'Beim Öffnen der Karte erhält Google Ihre IP-Adresse und kann Cookies verwenden.',mapOff:'Google-Karte ausblenden'}
  };
  let choice = null, loaded = false, banner, returnFocus;
  const lang = () => {
    const code=(document.documentElement.dataset?.staticLanguage || document.documentElement.lang).split('-')[0];
    return words[code] ? code : 'en';
  };
  const read = () => {try {const v=JSON.parse(localStorage.getItem(KEY)); if(!v){const old=JSON.parse(localStorage.getItem('lakehouse-consent-v1'));if(old?.choice==='declined'&&old.time<=Date.now()&&Date.now()-old.time<AGE)return 'declined';} return v && v.version===2 && ['accepted','declined'].includes(v.choice) && v.time<=Date.now() && Date.now()-v.time<AGE ? v.choice:null;} catch {return null;}};
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function(){window.dataLayer.push(arguments);};
  window['ga-disable-'+ID] = true;
  window.gtag('consent','default',denied);
  function eraseCookies() {
    document.cookie.split(';').forEach(part => {
      const name=part.trim().split('=')[0];
      if (!/^_ga(?:_|$)/.test(name)) return;
      ['',location.hostname,'.'+location.hostname,'.lakehousedalarna.com'].forEach(domain => {
        document.cookie=name+'=; Max-Age=0; path=/; SameSite=Lax'+(domain?'; domain='+domain:'');
      });
    });
  }

  // Optional consented bridge; disabled in the payment client until the backend is ready.
  const REVOKE_KEY='lakehouse-confirmation-revoke-v2', REVOKE_AGE=26*60*60*1000;
  let revoking=false;
  function tokens(){
    try{
      const data=JSON.parse(localStorage.getItem(REVOKE_KEY)||'[]');
      return Array.isArray(data)?data.filter(v=>v&&typeof v.token==='string'&&/^[a-f0-9]{64}$/.test(v.token)&&Number.isSafeInteger(v.time)&&v.time<=Date.now()&&Date.now()-v.time<REVOKE_AGE).slice(0,20):[];
    }catch{return [];}
  }
  function saveTokens(v){
    if(v.length)localStorage.setItem(REVOKE_KEY,JSON.stringify(v));
    else localStorage.removeItem(REVOKE_KEY);
  }
  async function revokePending(){
    if(revoking)return;
    const pending=tokens();
    try{saveTokens(pending);}catch{return;}
    if(!pending.length)return;
    revoking=true;
    try{
      const {bookingRelease,getBookingAppCheckToken}=await import('/booking-next/release-config.mjs?v=20261221-live-1');
      if(!bookingRelease.enabled||bookingRelease.mode!=='live')return;
      const appCheck=await getBookingAppCheckToken();
      for(const row of pending){
        try{
          const r=await fetch(bookingRelease.endpoint.replace(/\/$/,'')+'/analytics/revoke',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json','X-Firebase-AppCheck':appCheck},body:JSON.stringify({token:row.token})});
          if(r.ok)saveTokens(tokens().filter(x=>x.token!==row.token));
        }catch{/* Retry on next page visit while declined. */}
      }
    }catch{}finally{revoking=false;}
  }
  async function serverContext(){
    if(read()!=='accepted'||choice!=='accepted'||isExcluded()||!loaded)return null;
    const get=field=>new Promise(resolve=>{try{window.gtag('get',ID,field,resolve);}catch{resolve(null);}});
    try{
      const values=await Promise.race([Promise.all([get('client_id'),get('session_id')]),new Promise(resolve=>setTimeout(()=>resolve(null),450))]);
      if(!values||read()!=='accepted'||choice!=='accepted'||isExcluded())return null;
      const [clientId,rawSession]=values,sessionId=Number(rawSession);
      if(typeof clientId!=='string'||!/^\d{1,20}\.\d{1,20}$/.test(clientId)||!Number.isSafeInteger(sessionId)||sessionId<=0)return null;
      const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
      const pending=tokens();if(pending.length>=20)return null;
      saveTokens([...pending,{token,time:Date.now()}]);
      return {consent:'analytics-v2',clientId,sessionId,campaignCity,token};
    }catch{return null;}
  }
  function start() {
    if (choice!=='accepted'||isExcluded()) {void revokePending();clearCity();window['ga-disable-'+ID]=true;window.gtag('consent','update',denied);eraseCookies();return;}
    window['ga-disable-'+ID]=false;
    window.gtag('consent','update',{...denied,analytics_storage:'granted'});
    rememberCity();
    if (loaded) return;
    loaded=true;
    // Drop arbitrary queries and fragments, including contact/form content.
    window.gtag('js',new Date());
    const query=new URLSearchParams(location.search), campaign={};
    const source=query.get('utm_source'), medium=query.get('utm_medium');
    // Known AI referrals only. Preserve generic Google/Bing attribution: their normal
    // search traffic cannot reliably be distinguished from AI search.
    const aiSources=Object.freeze({"chatgpt.com":"chatgpt.com","chatgpt":"chatgpt.com","chat.openai.com":"chatgpt.com","perplexity.ai":"perplexity.ai","perplexity":"perplexity.ai","www.perplexity.ai":"perplexity.ai","copilot.microsoft.com":"copilot.microsoft.com","copilot":"copilot.microsoft.com","gemini.google.com":"gemini.google.com","gemini":"gemini.google.com","claude.ai":"claude.ai","claude":"claude.ai"});
    let refHost='';
    try {refHost=new URL(referrer).hostname.toLowerCase();}catch{}
    const knownAi=value=>typeof value==='string' && Object.hasOwn(aiSources,value.toLowerCase()) ? aiSources[value.toLowerCase()] : '';
    const regularSource=['google','bing','instagram','facebook','facebook.com','meta','newsletter','dalarna.nu'].includes(source);
    const aiSource=knownAi(source)||(!regularSource&&!source?knownAi(refHost):'');
    if(regularSource)campaign.campaign_source=source;
    else if(aiSource)campaign.campaign_source=aiSource;
    if(['organic','social','paid_social','cpc','email','referral','paid_referral'].includes(medium))campaign.campaign_medium=medium;
    else if(aiSource)campaign.campaign_medium='referral';
    // Only approved public campaign labels; never forward arbitrary query content.
    if(['foretagspresentation_2026','dalarna_nu','skivm_2027_muenchen','vinter_2027_januari','januari_2027'].includes(query.get('utm_campaign')))campaign.campaign_name=query.get('utm_campaign');
    if(['artikel','facebook_inlagg'].includes(query.get('utm_content'))|| (source==='meta'&&medium==='paid_social'&&query.get('utm_campaign')==='januari_2027'&&approvedCity(query.get('utm_content'))))campaign.campaign_content=query.get('utm_content');
    window.gtag('config',ID,{
      send_page_view:true,page_location:location.origin+location.pathname,page_referrer:referrer,
      ...campaign,...(campaignCity?{campaign_city:campaignCity}:{}),site_language:lang(),allow_google_signals:false,allow_ad_personalization_signals:false,
      cookie_expires:AGE/1000,cookie_update:false,cookie_flags:'SameSite=Lax;Secure'
    });
    const tag=document.createElement('script');tag.async=true;tag.src='https://www.googletagmanager.com/gtag/js?id='+ID;
    tag.id='lakehouse-ga';document.head.appendChild(tag);
    if(/^\/(?:sv\/boka|en\/booking|de\/buchen|nl\/boeken|fr\/reservation)\/?$/.test(location.pathname))track('booking_page_viewed',{placement:'booking_form'});
  }
  function apply(next, persist=true) {
    choice=next;
    if (persist) {try {localStorage.setItem(KEY,JSON.stringify({version:2,choice:next,time:Date.now()}));} catch {}}
    if(next==='accepted') start();
    else {void revokePending();clearCity();window['ga-disable-'+ID]=true;window.gtag('consent','update',denied);eraseCookies();try{sessionStorage.removeItem('lakehouse-payment-checkout-v1');}catch{}}
    if(banner) banner.hidden=true;
    if(returnFocus) {returnFocus.focus();returnFocus=null;}
    if(next==='accepted') window.dispatchEvent(new Event('lakehouse-analytics-ready'));
  }
  function show(focus=false) {
    render();banner.hidden=false;
    if(focus) {returnFocus=document.activeElement;banner.querySelector('button').focus();}
  }
  function render() {
    if(!banner)return;
    const w=words[lang()];
    banner.setAttribute('aria-label',w.settings);
    banner.innerHTML='<div><strong>'+w.title+'</strong><p>'+w.text+' <a href="/privacy/'+lang()+'.html">'+w.policy+'</a>.</p></div><div class="consent-actions"><button type="button" data-choice="accepted">'+w.accept+'</button><button type="button" data-choice="declined">'+w.decline+'</button>'+(choice?'<button type="button" data-consent-close>'+w.close+'</button>':'')+'</div>';
    document.querySelectorAll('[data-cookie-settings]').forEach(b=>b.textContent=w.settings);
    document.querySelectorAll('[data-privacy-link]').forEach(a=>{a.textContent=w.policy;a.href='/privacy/'+lang()+'.html';});
  }
  function track(event,params) {
    if(read()!==choice)apply(read(),false);
    if(choice!=='accepted'||isExcluded())return;
    window.gtag('event',event,{send_to:ID,site_language:lang(),...(campaignCity?{campaign_city:campaignCity}:{}),...params});
    return true;
  }
  function measureAutumn() {
    const root=document.getElementById('autumn-2027')?.shadowRoot;
    if(!root)return;
    const link=root.querySelector('a');
    const buttons=[...root.querySelectorAll('.months button')];
    if(!link||buttons.length!==3)return;
    const placement='autumn_2027';
    let selected=false, viewed=false;
    function view(){
      if(!viewed&&!document.hidden) viewed=!!track('autumn_2027_view',{placement});
    }
    if('IntersectionObserver' in window){
      let visible=false;
      const check=()=>{if(visible)view();};
      const observer=new IntersectionObserver(entries=>{
        visible=entries.at(-1).intersectionRatio>=0.5;
        check();
      },{threshold:0.5});
      observer.observe(root.querySelector('h2'));
      window.addEventListener('lakehouse-analytics-ready',check);
      document.addEventListener('visibilitychange',check);
    }
    function record(action){
      const month=new URL(link.href).searchParams.get('month');
      if(!/^2027-(09|10|11)$/.test(month))return;
      view();
      const params={placement,calendar_month:month,month_choice:selected?'active':'default'};
      // Keep months reportable by event name even without custom dimensions.
      track('autumn_2027_'+action+'_'+month.slice(-2)+(selected?'':'_default'),params);
      if(action==='open')track('booking_click',{...params,destination:'booking'});
    }
    buttons.forEach(button=>button.addEventListener('click',()=>{
      selected=true;
      record('select');
    }));
    link.addEventListener('click',()=>record('open'));
  }
  function trackCalendar(event, name) {
    const source=event.detail?.params || {}, params={placement:'booking_calendar'};
    // Explicit allowlist prevents accidental form content reaching Google.
    for(const key of ['calendar_month','arrival_date','departure_date']) {
      const pattern=key==='calendar_month'?/^20\d{2}-(0[1-9]|1[0-2])$/:/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
      if(pattern.test(source[key] || ''))params[key]=source[key];
    }
    for(const key of ['available_nights','unavailable_nights','unknown_nights','bookable_arrivals','stay_nights']) {
      if(Number.isInteger(source[key])&&source[key]>=0&&source[key]<=730)params[key]=source[key];
    }
    if(['available','partly_available','no_available_nights','no_available_stays','unknown','past'].includes(source.calendar_status))params.calendar_status=source.calendar_status;
    if(['available','below_minimum_stay'].includes(source.selection_status))params.selection_status=source.selection_status;
    const sent=track(name,params);
    if(event.detail)event.detail.sent=Boolean(sent);
  }
  function init() {
    banner=document.querySelector('body > .cookie-banner[data-initial-consent]');
    if(!banner){
      banner=document.createElement('section');banner.className='cookie-banner';banner.hidden=true;
      // In normal flow: never covers photography, navigation or booking controls.
      document.body.prepend(banner);
    }
    const offsetNav=()=>document.documentElement.style.setProperty('--consent-nav-offset',Math.max(0,banner.getBoundingClientRect().bottom)+'px');
    new ResizeObserver(offsetNav).observe(banner);
    window.addEventListener('scroll',offsetNav,{passive:true});
    const footer=document.querySelector('footer .footer-links')||document.querySelector('footer');
    if(footer){
      const settings=document.createElement('button');settings.type='button';settings.dataset.cookieSettings='';footer.append(settings);
      const policy=document.createElement('a');policy.dataset.privacyLink='';footer.append(policy);
    }
    if(['off','on'].includes(query.get('analytics'))) {
      const status=document.createElement('p');status.setAttribute('role','status');
      status.textContent=exclusionSaved
        ? (excluded?'Dina besök i den här webbläsaren är undantagna från Google Analytics. / Analytics excluded in this browser.':'Undantaget är avstängt. Statistik kräver fortfarande ditt samtycke. / Analytics still requires your consent.')
        : 'Inställningen kunde inte sparas. / This browser could not save the setting.';
      document.body.prepend(status);
    }
    choice=read();render();
    if(choice==='accepted')start();else {void revokePending();clearCity();eraseCookies();if(!choice)show();}
    document.addEventListener('click',e=>{
      const target=e.target.closest('button,a');if(!target)return;
      if(target.hasAttribute('data-cookie-settings')){show(true);banner.scrollIntoView({block:'start'});return;}
      if(target.dataset.choice){apply(target.dataset.choice);return;}
      if(target.hasAttribute('data-consent-close')){banner.hidden=true;if(returnFocus)returnFocus.focus();return;}
      if(target.tagName!=='A')return;
      const u=new URL(target.href,location.href);let event,kind;
      if(/(^|\.)airbnb\.(com|se|de|nl|at|ch|co\.uk)$/.test(u.hostname)){event='airbnb_click';kind='airbnb';}
      else if(u.hostname==='wa.me'||u.hostname==='api.whatsapp.com'){event='click_whatsapp';kind='whatsapp';}
      else if(['mailto:','tel:'].includes(u.protocol)){event='contact_click';kind=u.protocol==='mailto:'?'email':'phone';}
      else if(u.origin===location.origin && /^\/(en\/booking\/|sv\/boka\/|de\/buchen\/|nl\/boeken\/|fr\/reservation\/|booking\.html)$/.test(u.pathname)){event='booking_click';kind='booking';}
      if(event==='booking_click')track('click_check_availability',{destination:'booking'});
      if(event==='airbnb_click')track('click_airbnb',{destination:'airbnb'});
      if(event)track(event,{destination:kind,placement:target.hasAttribute('data-lhd-sticky-booking')?'floating_booking':target.closest('footer')?'footer':target.closest('nav')?'navigation':target.classList.contains('whatsapp-float')?'floating':'content'});
    });
    window.addEventListener('storage',e=>{if(e.key===INTERNAL){excluded=e.newValue==='1';apply(read(),false);}if(e.key===KEY){apply(read(),false);if(!choice)show();}});
    window.addEventListener('site-language-change',render);
    window.addEventListener('lakehouse-calendar-month-viewed',e=>trackCalendar(e,'view_calendar_month'));
    window.addEventListener('lakehouse-calendar-date-selected',e=>trackCalendar(e,'select_calendar_date'));
    window.addEventListener('lakehouse-booking-dates-selected',e=>trackCalendar(e,'select_booking_dates'));
    window.addEventListener('lakehouse-booking-start',e=>{const sent=track('start_booking_request',{placement:'booking_form'});if(e?.detail)e.detail.sent=Boolean(sent);});
    const journeyEvents=Object.freeze({
      'lakehouse-booking-details-viewed':'booking_details_viewed',
      'lakehouse-booking-review-viewed':'booking_review_viewed',
      'lakehouse-booking-request-attempt':'booking_request_attempt',
      'lakehouse-booking-request-failed':'booking_request_failed'
    });
    for(const [type,name] of Object.entries(journeyEvents))window.addEventListener(type,e=>{const sent=track(name,{placement:'booking_form'});if(e?.detail)e.detail.sent=Boolean(sent);});
    window.addEventListener('lakehouse-booking-guests-changed', e=>{
      const field=e.detail?.params?.guest_field;
      if(field==='adults'||field==='children') e.detail.sent=Boolean(track('booking_guests_changed',{placement:'booking_form',guest_field:field}));
    });
    window.addEventListener('lakehouse-booking-price-displayed', e=>{
      const mode=e.detail?.params?.guest_selection;
      const sent=track('booking_price_displayed',{placement:'booking_form',guest_selection:['default','changed','restored'].includes(mode)?mode:'unknown'});
      if(e.detail)e.detail.sent=Boolean(sent);
    });
    const paymentEvents=Object.freeze({
      'lakehouse-payment-quote':'booking_quote_verified',
      'lakehouse-payment-quote-failed':'booking_quote_failed',
      'lakehouse-payment-terms-accepted':'booking_terms_accepted',
      'lakehouse-payment-checkout-attempt':'booking_checkout_attempt',
      'lakehouse-payment-checkout-failed':'booking_checkout_failed',
      'lakehouse-payment-checkout-open':'booking_checkout_opened',
      'lakehouse-payment-returned':'booking_payment_returned',
      'lakehouse-payment-cancelled':'booking_payment_cancelled'
    });
    for(const [type,name] of Object.entries(paymentEvents)){
      window.addEventListener(type,e=>{const sent=track(name,{placement:'secure_booking',page_location:location.origin+location.pathname,page_referrer:referrer});if(e?.detail)e.detail.sent=Boolean(sent);});
    }
    window.addEventListener('lakehouse-booking-received',()=>track('submit_booking_request',{placement:'booking_form',delivery_method:'web3forms',delivery_status:'received'}));
    window.addEventListener('lakehouse-booking-submit',()=>track('booking_request_email_handoff',{placement:'booking_form',delivery_method:'email_app',delivery_status:'handoff'}));
    window.addEventListener('lakehouse-contact-intent',()=>track('contact_click',{destination:'email',placement:'booking_form'}));
    window.addEventListener('pageshow',()=>{if(read()!==choice){apply(read(),false);if(!choice)show();}});
    if(choice==='accepted')window.dispatchEvent(new Event('lakehouse-analytics-ready'));
  }
  window.lakeConsent={open:()=>show(true),serverContext};
  if(document.readyState==='complete'||document.getElementById('autumn-2027')?.shadowRoot)measureAutumn();
  else document.addEventListener('DOMContentLoaded',measureAutumn,{once:true});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
