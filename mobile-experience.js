/* Mobile navigation and booking navigation only. Never handles payments or price calculations. */
(() => {
 'use strict';
 const mobile=matchMedia('(max-width:760px)');
 const words={
  sv:{menu:'Meny',guests:'Välj antal gäster',next:'Fortsätt till bokning'},
  en:{menu:'Menu',guests:'Choose guests',next:'Continue to booking'},
  de:{menu:'Menü',guests:'Gäste auswählen',next:'Weiter zur Buchung'},
  nl:{menu:'Menu',guests:'Kies het aantal gasten',next:'Verder met boeken'},
  fr:{menu:'Menu',guests:'Choisir les voyageurs',next:'Continuer la réservation'}
 };
 const language=()=>document.documentElement.lang.toLowerCase().split('-')[0];
 const copy=()=>words[language()]||words.en;
 function setup(){
  const nav=document.querySelector('nav.navbar');
  if(nav){
   let toggle=null,panel=null,positions=[];
   const close=(focus=false)=>{if(!panel)return;panel.hidden=true;toggle.setAttribute('aria-expanded','false');if(focus)toggle.focus()};
   function configure(){
    if(mobile.matches&&!toggle){
     const menu=nav.querySelector('.site-menu,.mobile-quick-nav');
     const languages=nav.querySelector('.site-languages,.language-switcher');
     if(!menu)return;
     // Keep the original links and their listeners; restore their original positions on desktop.
     panel=document.createElement('div');panel.className='lhd-nav-panel';panel.id='lhd-mobile-menu';panel.hidden=true;
     toggle=document.createElement('button');toggle.type='button';toggle.className='lhd-nav-toggle';toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls',panel.id);
     toggle.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span></span>';
     toggle.querySelector('span').textContent=copy().menu+' · '+language().toUpperCase();
     positions=[menu,languages].filter(Boolean).map(el=>{const marker=document.createComment('lhd-nav-original');el.before(marker);panel.append(el);return [el,marker]});
     nav.classList.add('lhd-compact-nav');nav.append(toggle,panel);
     toggle.addEventListener('click',()=>{if(!panel.hidden){close();return}panel.hidden=false;toggle.setAttribute('aria-expanded','true')});
     panel.addEventListener('click',e=>{if(e.target.closest('a,button'))close()});
    }else if(!mobile.matches&&toggle){
     positions.forEach(([el,marker])=>marker.replaceWith(el));panel.remove();toggle.remove();panel=toggle=null;positions=[];nav.classList.remove('lhd-compact-nav');
    }
    document.documentElement.style.setProperty('--mobile-nav-height',nav.offsetHeight+'px');
   }
   configure();mobile.addEventListener('change',configure);
   if(typeof ResizeObserver==='function')new ResizeObserver(()=>document.documentElement.style.setProperty('--mobile-nav-height',nav.offsetHeight+'px')).observe(nav);
   document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel&&!panel.hidden)close(true)});
   document.addEventListener('pointerdown',e=>{if(panel&&!panel.hidden&&!nav.contains(e.target))close()});
   window.addEventListener('site-language-change',()=>{if(toggle)toggle.querySelector('span').textContent=copy().menu+' · '+language().toUpperCase()});
  }
  const sticky=document.querySelector('[data-lhd-sticky-booking]');
  if(!sticky)return;
  // The hero controls the seasonal destination; the fixed button mirrors it.
  const winter=document.querySelector('.hero [data-winter-calendar]');
  if(winter&&sticky.getAttribute('href')!=='#availability'){
   const mirror=()=>{sticky.href=winter.href};
   mirror();new MutationObserver(mirror).observe(winter,{attributes:true,attributeFilter:['href']});
  }
  const form=document.querySelector('[data-booking-request-form]');
  const continueLink=document.querySelector('[data-send-request-link]');
  const pricePanel=document.querySelector('.price-panel');
  if(!form||!continueLink||!pricePanel||form.classList.contains('lhd-journey'))return;
  pricePanel.id=pricePanel.id||'lhd-price-panel';
  const bar=sticky.closest('.lhd-sticky-booking');
  const original=sticky.textContent.trim();
  const arrival=form.querySelector('[data-check-in]'),departure=form.querySelector('[data-check-out]');
  const guests=document.querySelector('[data-guests-price]');
  const update=()=>{
   let label=original,destination='#availability',stage='dates';
   if(mobile.matches&&continueLink.getAttribute('aria-disabled')==='false'){
    label=copy().next;destination='#booking-request';stage='request';
   }else if(mobile.matches&&arrival?.value&&departure?.value&&!guests?.value){
    label=copy().guests;destination='#'+pricePanel.id;stage='guests';
   }
   if(sticky.textContent.trim()!==label)sticky.textContent=label;
   sticky.setAttribute('href',destination);sticky.dataset.stage=stage;
  };
  new MutationObserver(update).observe(continueLink,{attributes:true,attributeFilter:['aria-disabled']});
  document.addEventListener('change',update);document.addEventListener('click',e=>{if(e.target.closest('[data-calendar-grid]'))queueMicrotask(update)});
  mobile.addEventListener('change',update);window.addEventListener('site-language-change',update);
  sticky.addEventListener('click',e=>{
   // Reuse existing validated continuation link, without duplicating any business logic.
   if(sticky.dataset.stage==='request'&&continueLink.getAttribute('aria-disabled')==='false'){e.preventDefault();continueLink.click()}
  });
  // Once actually completing the form, free the bottom edge for controls and keyboard.
  if(typeof IntersectionObserver==='function')new IntersectionObserver(entries=>{
   bar.dataset.formInView=String(entries.some(entry=>entry.isIntersecting));
  },{threshold:0,rootMargin:'-65px 0px -220px 0px'}).observe(form);
  form.addEventListener('focusin',()=>{bar.dataset.fieldFocused='true'});
  form.addEventListener('focusout',()=>queueMicrotask(()=>{bar.dataset.fieldFocused=String(form.contains(document.activeElement))}));
  update();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});else setup();
})();