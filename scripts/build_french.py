"""Rebuild French translations after the existing language finalizer. Review content/fr.json when source copy changes."""
from pathlib import Path
import re, json, html
from seo_markup import lodging_node
from html.parser import HTMLParser
from urllib.parse import quote
import xml.etree.ElementTree as ET
ROOT=Path(__file__).resolve().parents[1]
import os
os.chdir(ROOT)
BASE='https://lakehousedalarna.com/'
FR={'en/':'fr/', 'en/house/':'fr/la-maison/', 'en/explore-dalarna/':'fr/decouvrir-la-dalecarlie/', 'en/booking/':'fr/reservation/', 'en/falun-2027-accommodation/':'fr/hebergement-falun-2027/', 'sweden-lake-house.html':'fr/maison-vacances-suede/', 'ski-holiday-sweden.html':'fr/vacances-ski-suede/', 'privacy/en.html':'privacy/fr.html'}
D=json.loads(Path('content/fr.json').read_text(encoding="utf-8"))
def file(route):return Path(route+'index.html' if route.endswith('/') else route)
def trans(s):
 k=re.sub(r'\s+',' ',s).strip()
 return re.match(r'^\s*',s)[0]+D[k]+re.search(r'\s*$',s)[0] if k in D else s
def route(s):
 for k,v in sorted(FR.items(),key=lambda x:-len(x[0])):
  for prefix in [BASE,'/']:
   if s==prefix+k or s.startswith(prefix+k+'#') or s.startswith(prefix+k+'?'):return s.replace(prefix+k,prefix+v,1)
 return s
def ld(x):
 if isinstance(x,list):return [ld(v) for v in x]
 if isinstance(x,dict):
  if x.get('@type')=='LodgingBusiness':return lodging_node()
  out={}
  for k,v in x.items():
   if k=='@type':out[k]=v
   elif k=='inLanguage':out[k]=v+['fr'] if isinstance(v,list) and 'fr' not in v else 'fr' if isinstance(v,str) else v
   else:out[k]=ld(v)
  return out
 if isinstance(x,str):return trans(route(x))
 return x
class French(HTMLParser):
 def __init__(self):super().__init__(convert_charrefs=True);self.out=[];self.mode=''
 def handle_decl(self,d):self.out.append('<!'+d+'>')
 def handle_comment(self,d):self.out.append('<!--'+d+'-->')
 def handle_starttag(self,t,attrs):
  a=dict(attrs)
  if t in ('style','script'): self.mode='json' if a.get('type')=='application/ld+json' else 'raw'
  if t=='html':
   a['lang']='fr'
   if 'data-static-language' in a:a['data-static-language']='fr'
  if t=='a' and 'lang' in a: 
   # preserve alternate destinations and native labels
   if 'aria-current' in a:del a['aria-current']
   if a.get('class')=='active':del a['class']
  else:
   if not (t=='link' and a.get('hreflang')):
    for k in ['href','content']:
     if a.get(k):a[k]=route(a[k])
   for k in ['alt','title','placeholder','aria-label','data-caption']:
    if a.get(k):a[k]=trans(a[k])
  if t=='meta' and (a.get('name')=='description' or a.get('property') in ['og:title','og:description']):a['content']=trans(a['content'])
  if a.get('property')=='og:locale':a['content']='fr_FR'
  if t=='a' and 'wa.me/' in a.get('href','') and '?text=' in a['href']:
   a['href']=a['href'].split('?text=')[0]+'?text='+quote('Bonjour ! Je suis intéressé par un séjour à Lake House Dalarna et j’ai une question.')
  self.out.append('<'+t+''.join(' '+k+('="'+html.escape(v,quote=True)+'"' if v is not None else '') for k,v in a.items())+'>')
 def handle_startendtag(self,t,a):self.handle_starttag(t,a)
 def handle_endtag(self,t):
  self.out.append('</'+t+'>')
  if t in ('script','style'):self.mode=''
 def handle_data(self,s):
  if self.mode=='json':self.out.append(json.dumps(ld(json.loads(s)),ensure_ascii=False))
  elif self.mode=='raw':self.out.append(s)
  else:self.out.append(html.escape(trans(s),quote=False))
ns={'s':'http://www.sitemaps.org/schemas/sitemap/0.9','x':'http://www.w3.org/1999/xhtml'}
sitemap=ET.fromstring(Path('sitemap.xml').read_text())
for u in list(sitemap):
 if u.find('s:loc',ns).text.removeprefix(BASE) in FR.values():sitemap.remove(u);continue
 for link in list(u.findall('x:link',ns)):
  if link.get('hreflang')=='fr':u.remove(link)
clusters={}
for u in sitemap:
 en=next((x.get('href') for x in u.findall('x:link',ns) if x.get('hreflang')=='en'),None)
 if en and en.removeprefix(BASE) in FR:
  clusters.setdefault(en.removeprefix(BASE),[]).append(u.find('s:loc',ns).text.removeprefix(BASE))
def strip_fr(s):
 return re.sub(r'<a\b[^>]*lang="fr"[^>]*>.*?</a>|<link\b[^>]*hreflang="fr"[^>]*>', '', s, flags=re.S)
def add_language(s,dst,active=False):
 s=strip_fr(s)
 alt=f'<link rel="alternate" hreflang="fr" href="{BASE+dst}">'
 s=s.replace('</head>',alt+'</head>',1)
 def nav(m):
  type=m.group(2)
  if type=='privacy-languages':a=f'<a href="/{dst}" lang="fr">Français</a>'
  elif type=='site-languages':a=f'<a href="/{dst}" lang="fr"'+(' aria-current="true"' if active else '')+'>FR</a>'
  else:a=f'<a href="/{dst}" lang="fr" aria-label="Français"'+(' class="active" aria-current="page"' if active else '')+'><span class="flag flag-fr" aria-hidden="true"></span><small>FR</small></a>'
  return m.group(1)+a+m.group(3)
 s,n=re.subn(r'(<(?:div|nav) class="(site-languages|language-switcher|privacy-languages)"[^>]*>.*?)(</(?:div|nav)>)',nav,s,count=1,flags=re.S)
 assert n==1,dst
 return s
def cache(s):
 return re.sub(r'((?:src|href)="/(?:i18n\.js|analytics-consent\.js|euro-estimate\.js|booking\.js|house-photos\.js|site-navigation\.css|style\.css|seo\.js))(?:\?[^"]*)?"',r'\1?v=20261217-fr"',s)
changed=[]
for en,routes in clusters.items():
 target=FR[en]
 source=strip_fr(file(en).read_text())
 parser=French();parser.feed(source)
 result=cache(add_language(''.join(parser.out),target,True))
 if target=='fr/maison-vacances-suede/':
  faq=Path('content/fr-summer-faq.html').read_text(encoding='utf-8').strip()
  result,count=re.subn(r'<section class="guest-faq[^>]*>.*?</section>',lambda _:faq,result,flags=re.S)
  assert count==1,target
 if target=='privacy/fr.html':result=result.replace('</head>','<style>html[lang=fr] .privacy-languages{flex-wrap:wrap}html[lang=fr] .privacy-content{overflow-wrap:anywhere}</style></head>')
 p=file(target);p.parent.mkdir(parents=True,exist_ok=True);p.write_text(result);changed.append(str(p))
 for r in routes:
  p=file(r);s=p.read_text()
  s=s.replace('["sv", "en", "de", "nl-NL"]','["sv", "en", "de", "nl-NL", "fr"]')
  p.write_text(cache(add_language(s,target)));changed.append(str(p))
 # each existing url includes reciprocal fr; add new URL with exact same alternates
 original=next(u for u in sitemap if u.find('s:loc',ns).text==BASE+en)
 frlink=ET.Element('{'+ns['x']+'}link',{'rel':'alternate','hreflang':'fr','href':BASE+target})
 for u in list(sitemap):
  if u.find('s:loc',ns).text.removeprefix(BASE) in routes:u.append(ET.fromstring(ET.tostring(frlink)))
 new=ET.fromstring(ET.tostring(original));new.find('s:loc',ns).text=BASE+target;sitemap.append(new)
ET.register_namespace('',ns['s']);ET.register_namespace('xhtml',ns['x'])
Path('sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>'+ET.tostring(sitemap,encoding='unicode'));changed.append('sitemap.xml')
print("Generated 8 French pages and reciprocal language links.")

from optimize_summer import build as optimize_summer
optimize_summer()
