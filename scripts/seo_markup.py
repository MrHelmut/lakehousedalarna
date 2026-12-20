"""Shared structured data drawn from the rendered page; no prices or ratings."""
import json,re,html
def lodging_node():
    return json.loads("{\"@type\":\"LodgingBusiness\",\"@id\":\"https://lakehousedalarna.com/#lodging\",\"name\":\"Lake House Dalarna\",\"alternateName\":\"Solsidan Dalarna\",\"url\":\"https://lakehousedalarna.com/\",\"image\":\"https://lakehousedalarna.com/images/hero-lake-house.png.webp\",\"address\":{\"@type\":\"PostalAddress\",\"addressLocality\":\"Falun\",\"addressRegion\":\"Dalarna\",\"addressCountry\":\"SE\"},\"petsAllowed\":false,\"sameAs\":[\"https://www.airbnb.com/rooms/1599218765535089311\",\"https://airbnb.com/h/solsidan-dalarna\",\"https://www.instagram.com/solsidan_dalarna/\",\"https://www.facebook.com/SolsidanDalarna/\",\"https://www.linkedin.com/company/solsidan-dalarna/\",\"https://ferienhausliebe.de/en/accommodation/swedish-architect-designed-lakeside-house-with-panoramic-views/\",\"https://www.stugsidan.se/leie-villa-falun-16954\"],\"subjectOf\":{\"@type\":\"Article\",\"url\":\"https://dalarna.nu/semesterhus-vid-rogsjon/\",\"name\":\"Semesterhus vid Rogsjön – upptäck Lake House Dalarna\"},\"containsPlace\":{\"@type\":\"Accommodation\",\"numberOfBedrooms\":3,\"occupancy\":{\"@type\":\"QuantitativeValue\",\"value\":6},\"floorSize\":{\"@type\":\"QuantitativeValue\",\"value\":200,\"unitCode\":\"MTK\"}},\"amenityFeature\":[{\"@type\":\"LocationFeatureSpecification\",\"name\":\"Private sandy beach\",\"value\":true},{\"@type\":\"LocationFeatureSpecification\",\"name\":\"Private sauna\",\"value\":true},{\"@type\":\"LocationFeatureSpecification\",\"name\":\"Boat\",\"description\":\"Available during the boating season, subject to weather and ice conditions.\",\"value\":true},{\"@type\":\"LocationFeatureSpecification\",\"name\":\"SUP\",\"description\":\"Seasonal; not available in winter.\",\"value\":true},{\"@type\":\"LocationFeatureSpecification\",\"name\":\"EV charger\",\"value\":true},{\"@type\":\"LocationFeatureSpecification\",\"name\":\"Step-free guest entrance\",\"value\":true},{\"@type\":\"LocationFeatureSpecification\",\"name\":\"Step-free bathroom access and shower\",\"value\":true}]}")

def website_node():
    site='https://lakehousedalarna.com/'
    return {'@type':'WebSite','@id':site+'#website','url':site,'name':'Lake House Dalarna','alternateName':'Solsidan Dalarna','inLanguage':['sv','en','de','nl-NL','fr']}

def add_markup(result,lang,url,title,description):
    site='https://lakehousedalarna.com/'
    graph=[website_node(),
           lodging_node(),
           {'@type':'WebPage','@id':url+'#webpage','url':url,'name':title,'description':description,'inLanguage':('nl-NL' if lang=='nl' else lang),'isPartOf':{'@id':site+'#website'},'about':{'@id':site+'#lodging'}}]
    faq=re.search(r'<section class="[^"]*\bguest-faq\b[^"]*"[^>]*>(.*?)</section>',result,re.S)
    if faq:
        clean=lambda v: html.unescape(re.sub('<[^>]+>','',v)).strip()
        pairs=re.findall(r'<summary>(.*?)</summary><p>(.*?)</p>',faq[1],re.S)
        graph.append({'@type':'FAQPage','@id':url+'#guest-questions','inLanguage':('nl-NL' if lang=='nl' else lang),'mainEntity':[{'@type':'Question','name':clean(q),'acceptedAnswer':{'@type':'Answer','text':clean(a)}} for q,a in pairs]})
    elif 'class="seo-faq"' in result:
        clean=lambda v: html.unescape(re.sub('<[^>]+>','',v)).strip()
        block=re.search(r'<div class="seo-faq">(.*?)</div>',result,re.S)
        pairs=re.findall(r'<h3>(.*?)</h3>\s*<p>(.*?)</p>',block[1],re.S)
        graph.append({'@type':'FAQPage','@id':url+'#guest-questions','inLanguage':('nl-NL' if lang=='nl' else lang),'mainEntity':[{'@type':'Question','name':clean(q),'acceptedAnswer':{'@type':'Answer','text':clean(a)}} for q,a in pairs]})
    return result.replace('</head>','<script type="application/ld+json">'+json.dumps({'@context':'https://schema.org','@graph':graph},ensure_ascii=False).replace('</','<\\/')+'</script></head>')
