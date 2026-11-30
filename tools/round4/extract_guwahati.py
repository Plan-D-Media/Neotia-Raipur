"""Round 4: extract the body content of the client's Guwahati speciality pages, word for word, into JSON.

    python tools/round4/extract_guwahati.py <slug> <saved.html> [out.json]

Walks the page's <section> elements in order (skipping the banner, the booking form, the doctor list, header,
footer, nav, modals) and records, in document order: headings, paragraphs, service cards (icon + title + text),
detail cards (title + list), feature cards, CTA labels and the FAQs. Nothing is reworded here; localisation and the
agreed copy fixes happen in tools/round4/build_content.py.
"""
import json
import re
import sys
from html.parser import HTMLParser

SKIP_SECTION = ('banner-sec', 'app-sec', 'special-doctor-sec')


class Node:
    def __init__(self, tag, attrs, parent=None):
        self.tag, self.attrs, self.parent, self.children, self.text = tag, dict(attrs), parent, [], ''

    def cls(self):
        return self.attrs.get('class', '')

    def all_text(self):
        parts = [self.text] + [c.all_text() for c in self.children]
        return ' '.join(' '.join(parts).split())

    def find_all(self, pred, out=None):
        out = [] if out is None else out
        for c in self.children:
            if pred(c):
                out.append(c)
            c.find_all(pred, out)
        return out

    def direct(self, tag):
        return [c for c in self.children if c.tag == tag]


class TreeParser(HTMLParser):
    VOID = {'img', 'br', 'hr', 'input', 'meta', 'link', 'source'}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node('root', [])
        self.cur = self.root

    def handle_starttag(self, tag, attrs):
        n = Node(tag, attrs, self.cur)
        self.cur.children.append(n)
        if tag not in self.VOID:
            self.cur = n

    def handle_endtag(self, tag):
        n = self.cur
        while n is not None and n.tag != tag:
            n = n.parent
        if n is not None and n.parent is not None:
            self.cur = n.parent

    def handle_data(self, data):
        if data.strip():
            self.cur.text += (' ' if self.cur.text else '') + ' '.join(data.split())


def clean(html):
    html = re.sub(r'<script.*?</script>|<style.*?</style>|<noscript.*?</noscript>', '', html, flags=re.S)
    return html


def text_of(n):
    return n.all_text()


def extract(slug, html):
    p = TreeParser()
    p.feed(clean(html))
    sections = [s for s in p.root.find_all(lambda n: n.tag == 'section') if not any(k in s.cls() for k in SKIP_SECTION)]
    out = {'slug': slug, 'title': '', 'sections': [], 'icons': []}
    t = p.root.find_all(lambda n: n.tag == 'title')
    if t:
        out['title'] = text_of(t[0])
    for s in sections:
        sec = {'class': s.cls(), 'heading': '', 'blocks': []}
        # top-level walk: headings, paragraphs, cards, lists, links
        def walk(n, depth=0):
            tag = n.tag
            cls = n.cls()
            if tag in ('h1', 'h2') and 'pead_text' not in cls and 'card-title' not in cls:
                txt = text_of(n)
                if txt:
                    if not sec['heading'] and not sec['blocks']:
                        sec['heading'] = txt
                    else:
                        sec['blocks'].append({'type': 'heading', 'text': txt})
                return
            if tag == 'p' and 'about-desc' in cls or (tag == 'p' and not n.find_all(lambda c: c.tag in ('a', 'button'))):
                txt = text_of(n)
                if txt:
                    sec['blocks'].append({'type': 'p', 'text': txt})
                return
            if 'about-card' in cls and tag == 'div' and 'about-cards' not in cls:
                img = n.find_all(lambda c: c.tag == 'img')
                h = n.find_all(lambda c: c.tag in ('h3', 'h4', 'h5'))
                ps = n.find_all(lambda c: c.tag == 'p')
                item = {'title': text_of(h[0]) if h else '', 'text': ' '.join(text_of(x) for x in ps), 'icon': img[0].attrs.get('src', '') if img else '', 'iconAlt': img[0].attrs.get('alt', '') if img else ''}
                if item['icon']:
                    out['icons'].append(item['icon'])
                _push_item(sec, 'cards', item)
                return
            if 'service-card' in cls:
                h = n.find_all(lambda c: c.tag in ('h3', 'h4'))
                lis = n.find_all(lambda c: c.tag == 'li')
                ps = n.find_all(lambda c: c.tag == 'p')
                item = {'title': text_of(h[0]) if h else '', 'text': ' '.join(text_of(x) for x in ps), 'list': [text_of(li) for li in lis]}
                _push_item(sec, 'detail-cards', item)
                return
            if 'feature-card' in cls:
                h = n.find_all(lambda c: c.tag in ('h2', 'h3', 'h4', 'h5'))
                ps = n.find_all(lambda c: c.tag == 'p')
                if h:
                    item = {'title': text_of(h[0]), 'text': ' '.join(text_of(x) for x in ps)}
                    _push_item(sec, 'feature-cards', item)
                else:
                    _push_item(sec, 'checklist', text_of(n))
                return
            if 'faq-item' in cls:
                q = n.find_all(lambda c: 'faq-text' in c.cls() or 'faq-question' in c.cls())
                a = n.find_all(lambda c: 'faq-answer' in c.cls())
                sec['blocks'].append({'type': 'faq', 'question': text_of(q[0]) if q else '', 'answer': text_of(a[0]) if a else ''})
                return
            if tag in ('a', 'button'):
                txt = text_of(n)
                if txt and len(txt) < 80:
                    sec['blocks'].append({'type': 'cta', 'text': txt, 'href': n.attrs.get('href', '')})
                return
            if tag == 'ul' and not n.find_all(lambda c: 'card' in c.cls()):
                items = [text_of(li) for li in n.direct('li')]
                if items:
                    sec['blocks'].append({'type': 'list', 'items': items})
                return
            for c in n.children:
                walk(c, depth + 1)
        walk(s)
        out['sections'].append(sec)
    return out


def _push_item(sec, kind, item):
    if sec['blocks'] and sec['blocks'][-1]['type'] == kind:
        sec['blocks'][-1]['items'].append(item)
    else:
        sec['blocks'].append({'type': kind, 'items': [item]})


def dump(data):
    lines = [f"# {data['slug']}  <title>{data['title']}"]
    for i, s in enumerate(data['sections']):
        lines.append(f"\n## [{i}] {s['class']}\n   H2: {s['heading']}")
        for b in s['blocks']:
            if b['type'] == 'p':
                lines.append(f"   p: {b['text']}")
            elif b['type'] == 'heading':
                lines.append(f"   H: {b['text']}")
            elif b['type'] == 'cta':
                lines.append(f"   CTA: [{b['text']}] -> {b['href']}")
            elif b['type'] == 'list':
                lines.append('   list: ' + ' | '.join(b['items']))
            elif b['type'] == 'checklist':
                lines.append('   checklist: ' + ' | '.join(b['items']))
            elif b['type'] == 'faq':
                lines.append(f"   FAQ: {b['question']}\n        {b['answer']}")
            else:
                lines.append(f"   {b['type']} ({len(b['items'])}):")
                for it in b['items']:
                    extra = (' list=' + ' | '.join(it['list'])) if it.get('list') else ''
                    lines.append(f"     - {it.get('title','')} :: {it.get('text','')}{extra}" + (f"  [icon {it['icon']}]" if it.get('icon') else ''))
    return '\n'.join(lines)


if __name__ == '__main__':
    slug, src = sys.argv[1], sys.argv[2]
    data = extract(slug, open(src, encoding='utf-8').read())
    if len(sys.argv) > 3:
        json.dump(data, open(sys.argv[3], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(dump(data))
