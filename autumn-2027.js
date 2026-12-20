(() => {
  const copy = {
en:['en/booking','Autumn 2027','Autumn by the lake','Dalarna, Sweden','Follow the forest paths by Lake Rogsjön, warm up in your private sauna and gather for dinner as the sun sets over the water.','Entire house','Up to 6 guests','3 bedrooms','Choose a month','September','October','November','Check availability','Request a stay from 13 September 2027.','About 3 hours by car from Stockholm Arlanda Airport (ARN).','The house in autumn','Dinner overlooking the lake','Private sauna','Previous photo','Next photo'],
de:['de/buchen','Herbst 2027','Herbst am See','Dalarna, Schweden','Erkunden Sie die Waldwege am Rogsjön, wärmen Sie sich in der eigenen Sauna auf und genießen Sie beim Abendessen den Sonnenuntergang über dem See.','Ganzes Haus','Bis zu 6 Gäste','3 Schlafzimmer','Monat wählen','September','Oktober','November','Verfügbarkeit prüfen','Aufenthalte ab 13. September 2027 anfragen.','Rund 3 Autostunden vom Flughafen Stockholm Arlanda (ARN).','Das Haus im Herbst','Abendessen mit Seeblick','Private Sauna','Vorheriges Foto','Nächstes Foto'],
nl:['nl/boeken','Herfst 2027','Herfst aan het meer','Dalarna, Zweden','Wandel door het bos bij het Rogsjönmeer en warm op in uw eigen sauna. Geniet tijdens het avondeten van de zon die achter het meer verdwijnt.','Hele huis','Tot 6 gasten','3 slaapkamers','Kies een maand','September','Oktober','November','Bekijk beschikbaarheid','Vraag een verblijf aan vanaf 13 september 2027.','Ongeveer 3 uur rijden vanaf de luchthaven Stockholm Arlanda (ARN).','Het huis in de herfst','Dineren met uitzicht op het meer','Privésauna','Vorige foto','Volgende foto'],
fr:['fr/reservation','Automne 2027','Un automne au bord du lac','Dalécarlie, Suède','Après une balade en forêt près du lac Rogsjön, profitez de votre sauna privé. Le soir, admirez le coucher du soleil sur le lac depuis la table du dîner.','Maison entière','6 personnes max.','3 chambres','Choisissez un mois','Septembre','Octobre','Novembre','Voir les disponibilités','Séjours sur demande à partir du 13 septembre 2027.','À environ 3 h de route de l’aéroport de Stockholm Arlanda (ARN).','La maison en automne','Dîner avec vue sur le lac','Sauna privé','Photo précédente','Photo suivante'],
sv:['sv/boka','Höst 2027','Höst vid Rogsjön','Dalarna, Sverige','Ta en promenad i skogen vid Rogsjön och värm er i den egna bastun. Samlas sedan runt middagsbordet medan solen går ner över sjön.','Hela huset','Upp till 6 gäster','3 sovrum','Välj månad','September','Oktober','November','Se lediga datum','Skicka en förfrågan för vistelser från 13 september 2027.','Cirka 3 timmar med bil från Stockholm Arlanda Airport (ARN).','Huset i höstskrud','Middag med sjöutsikt','Egen bastu','Föregående bild','Nästa bild']};
  const host = document.getElementById('autumn-2027');
  if (!host || host.shadowRoot) return;
  const root = host.attachShadow({mode:'open'});
  root.innerHTML = `<style>
*{box-sizing:border-box}
:host{display:block;color:#143042;font:400 16px Poppins,sans-serif;scroll-margin-top:225px}
h2,p{margin:0}
.panel{width:min(1190px,92%);margin:auto}
.control,.features,.months,a,.arrow{display:flex;align-items:center}
.control{justify-content:space-between}
svg{width:45px}
button,a{font:inherit;cursor:pointer;border:none;background:none;color:inherit;text-decoration:none}
.panel{display:grid;grid-template-columns:48% 52%;margin:36px auto;background:#fff;border-radius:22px;overflow:hidden;box-shadow:0 12px 45px #1430420c}
.photo{position:relative;background:#143042;min-height:585px}
img{position:absolute;width:100%;height:100%;object-fit:cover;object-position:50% 43%}
img:nth-child(2){object-position:55% center}
.control{position:absolute;inset:auto 0 0;padding:72px 28px 25px;color:white;background:linear-gradient(transparent,#071923cf);gap:10px;font-size:14px}
.arrow{border-radius:50%;border:1px solid #ffffffac;width:44px;height:44px;justify-content:center;flex:none;font-size:25px}
.arrow:hover{background:#ffffff33}
#caption{flex:1}
small{display:block;color:#ffdfaa;font-size:12px;letter-spacing:2px;margin-bottom:5px}
.copy{padding:clamp(28px,4vw,60px);align-self:center}
.tag{font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#85612a;font-weight:600}
h2{font-size:clamp(32px,3.55vw,52px);line-height:1.12;letter-spacing:-1.7px;margin:17px 0 20px;font-weight:600}
p{line-height:1.8;color:#485b66;margin:0}
.features{gap:9px;flex-wrap:wrap;font-size:14px;font-weight:500;margin:21px 0 27px;padding-bottom:24px;border-bottom:1px solid #e1e4e3}
.features span+span:before{content:'·';color:#a67f41;margin-right:9px}
strong{font-weight:600;font-size:15px}
.months{gap:8px;margin:12px 0 16px}
.months button{border:1px solid #ccd3d5;border-radius:24px;flex:1;font-size:14px;padding:11px 2px;font-weight:500}
.months button[aria-pressed=true]{background:#143042;color:white;border-color:#143042}
a{background:#c9a76e;border-radius:28px;min-height:52px;font-weight:600;justify-content:center;gap:14px}
a:hover{background:#d8b77d}
a:after{content:'→';font-size:21px}
#note,#drive{font-size:13px;line-height:1.6}
#note{margin:12px 0 22px}
#drive{display:flex;align-items:center;gap:12px}
#drive svg{width:23px;flex:none}

@media(max-width:850px){.panel{grid-template-columns:1fr;max-width:620px;margin:18px auto}
.photo{min-height:0;height:clamp(260px,72vw,420px)}
.copy{padding:26px 24px}
.control{padding:50px 18px 16px}
.features{font-size:13px;gap:6px;margin:16px 0;padding-bottom:15px}
.features span+span:before{margin-right:6px}
.months button{font-size:13px}
p{font-size:15px}
h2{margin:12px 0;font-size:33px}
.tag{font-size:10px;letter-spacing:1.4px}
}

@media(max-width:570px){#note,#drive{padding-right:36px}
.copy{padding:23px 18px}
.features{font-size:12px}
.months{gap:4px}
.months button{font-size:12px}
a{font-size:14px;margin-right:42px;padding:8px 10px;text-align:center;gap:8px}
@media(max-width:355px){a:after{display:none}}
.control{font-size:12px}
}

</style>
<section class="panel" aria-labelledby="heading"><div class="photo"><img loading="lazy" decoding="async" alt="" src="/autumn-rogsjon-2027.webp" srcset="/images/site/autumn-rogsjon-2027-mobile-780.webp 780w, /autumn-rogsjon-2027.webp 854w" sizes="(max-width:850px) 92vw, 48vw" width="854" height="1518">
<img loading="lazy" decoding="async" alt="" src="/images/site/webp/living-room-sunset.webp" hidden>
<img loading="lazy" decoding="async" alt="" src="/images/site/webp/sauna.webp" hidden><div class="control"><div id="caption" aria-live="polite"></div><button class="arrow">‹</button><button class="arrow">›</button></div></div>
<section class="copy"><div class="tag"></div><h2 id="heading"></h2><p id="desc"></p><div class="features"></div><strong id="choose"></strong><div class="months" role="group" aria-labelledby="choose"></div><a class="availability"></a><p id="note"></p><p id="drive"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M2 14l8-5V3a2 2 0 0 1 4 0v6l8 5v2l-8-2v5l3 2v1l-5-1-5 1v-1l3-2v-5l-8 2z"/></svg><span></span></p></section></section>`;
  const get = selector => root.querySelector(selector);
  const images = [...root.querySelectorAll('img')];
  const arrows = [...root.querySelectorAll('.arrow')];
  let slide = 0, month = 0;
  let language;
  const months = ['09','10','11'].map((code,index) => {
    const button = document.createElement('button');
    button.onclick = () => { month = index; updateMonth(); };
    get('.months').append(button);
    return {button,code};
  });

  function updateMonth() {
    months.forEach(({button},j) => button.setAttribute('aria-pressed',j===month));
    get('a').href = '/' + copy[language][0] + '/?month=2027-' + months[month].code + '#availability';
  }
  function showSlide(index) {
    slide = (index + images.length) % images.length;
    images.forEach((img,j) => { img.hidden = j !== slide; });
    const counter = document.createElement('small');
    counter.textContent = '0' + (slide + 1) + ' / 03';
    get('#caption').replaceChildren(counter, images[slide].alt);
  }
  function render(locale) {
    language = locale.split('-')[0];
    if (!copy[language]) language = 'en';
    const d = copy[language];
    get('.tag').textContent = d[1] + ' · ' + d[3];
    get('h2').textContent = d[2];
    get('#desc').textContent = d[4];
    get('.features').replaceChildren(...d.slice(5,8).map(text => {
      const span = document.createElement('span');
      span.textContent = text;
      return span;
    }));
    get('#choose').textContent = d[8];
    months.forEach(({button},j) => {button.textContent = d[9+j];});
    get('a').textContent = d[12];
    get('#note').textContent = d[13];
    get('#drive span').textContent = d[14];
    images.forEach((img,j) => {img.alt = d[15+j];});
    arrows.forEach((btn,j) => btn.setAttribute('aria-label',d[18+j]));
    updateMonth();
    showSlide(slide);
  }
  arrows[0].onclick = () => showSlide(slide-1);
  arrows[1].onclick = () => showSlide(slide+1);
  render(document.documentElement.lang);
  window.addEventListener('site-language-change', e => render(e.detail.language || document.documentElement.lang));
})();
