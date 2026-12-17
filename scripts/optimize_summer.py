"""Run after all translations to keep summer FAQs aligned with the visible answers."""
from pathlib import Path
import html
import json
import re

ROOT = Path(__file__).resolve().parents[1]
PAGES = {
    'sweden-lake-house.html': ('/en/booking/', 'Check availability and rates', 'Can I book directly'),
    'sv/semesterhus-vid-sjo/index.html': ('/sv/boka/', 'Se lediga datum och priser', 'Kan vi boka direkt'),
    'de/ferienhaus-schweden.html': ('/de/buchen/', 'Verfügbarkeit und Preise prüfen', 'Können wir schon'),
    'nl/vakantiehuis-zweden/index.html': ('/nl/boeken/', 'Bekijk beschikbaarheid en prijzen', 'Kunnen we ook'),
    'fr/maison-vacances-suede/index.html': ('/fr/reservation/', 'Voir les disponibilités et les tarifs', 'Peut-on réserver'),
}

def clean(value):
    return html.unescape(re.sub('<[^>]+>', '', value)).strip()

def optimize(source, booking, label, prefix):
    section = re.search(r'<section [^>]*id="guest-questions"[^>]*>.*?</section>', source, re.S)
    block = section[0]
    pairs = []
    def answer(match):
        question = clean(match[2])
        text = re.sub(r' <a class="faq-booking".*?</a>$', '', match[3])
        if question.startswith(prefix):
            text += f' <a class="faq-booking" href="{booking}">{label}</a>'
        pairs.append({'@type':'Question', 'name':question,
                      'acceptedAnswer':{'@type':'Answer', 'text':clean(text)}})
        return match[0][:match.start(3)-match.start()] + text + '</p>'
    updated = re.sub(r'<(summary|h3)>(.*?)</\1>\s*<p>(.*?)</p>', answer, block, flags=re.S)
    assert updated.count('class="faq-booking"') == 1 and len(pairs) >= 5
    source = source.replace(block, updated)
    if 'rel="preload" as="image"' not in source:
        hero = '/images/hero-lake-house.png.webp'
        assert hero in source.split('<main>')[1]
        source = source.replace('<link rel="stylesheet"', f'<link rel="preload" as="image" href="{hero}" fetchpriority="high"><link rel="stylesheet"', 1)
    raw = re.search(r'<script type="application/ld\+json">(.*?)</script>', source, re.S)[1]
    data = json.loads(raw)
    graph = data['@graph']
    page = next(n for n in graph if n['@type']=='WebPage')
    graph[:] = [n for n in graph if n['@type']!='FAQPage']
    graph.append({'@type':'FAQPage', '@id':page['url']+'#guest-questions',
                  'inLanguage':page['inLanguage'], 'mainEntity':pairs})
    return source.replace(raw, json.dumps(data, ensure_ascii=False).replace('</', r'<\/'))

def build():
    for name, options in PAGES.items():
        path = ROOT/name
        source = path.read_text(encoding='utf8')
        result = optimize(source, *options)
        assert optimize(result, *options) == result
        if result != source:
            path.write_text(result, encoding='utf8')

if __name__ == '__main__':
    build()
