"""Round 3: recover the original speciality page content from the pre-Round-2 views in git.

python tools/round3/extract_content.py
  -> tools/round3/content/<slug>.json   structured content (lead, sections, items, lists, chips, images, videos)
  -> tools/round3/content/<slug>.original.txt   the visible original text, one segment per line (for the restore check)

Source: `git show HEAD:views/<slug>.ejs` (HEAD = last commit before Round 2). Only the visible part of each page is
taken: the active content panel, the "dedicated clinic" strip and the case-study videos. Hidden tab panels
(class "panel" without "active": display:none in style.css) and HTML comments are excluded and listed in the report.
Round-1 wording (client-approved Kolkata / New Town removal) is applied where the committed text still had it.
Nothing else is rewritten, shortened or merged.
"""
import json
import os
import re
import subprocess
import sys
from html import escape, unescape
from html.parser import HTMLParser

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = os.path.join(ROOT, 'tools', 'round3', 'content')
os.makedirs(OUT, exist_ok=True)

PAGES = ['obstetrics-gynaecology', 'foetal-medicine', 'paediatrics', 'neonatal-intensive-care', 'paediatric-surgery', 'vaccination', 'diagnostics']

# Round-1 (client feedback) wording for the paragraphs that still carried Kolkata / New Town in the committed files.
# Keyed by the first 60 characters of the committed paragraph text.
ROUND1 = {
    'The department of Obstetrics and Gynaecology here provides c': 'The department of Obstetrics and Gynaecology here provides complete treatment for any kind of obstetric and gynaecological requirements. The department offers comprehensive women care including high-end obstetrics and gynaecological services for women of all ages. Our team of obstetricians and gynaecologists looks after women at every stage of life. Generally, women of different age groups have different types of concerns related to health and every gynae doctor provides utmost care to all the patients. At our hospital we provide superior quality of diagnostic, therapeutic, surgical as well as counselling facilities to women. Starting from puberty to childbirth to menopause, women go through multiple health issues which needs to be addressed at the earliest. The specialised and expert medical team also offer services related to high-risk pregnancy, infertility treatments, conventional gynaecological surgeries. The team also has diverse knowledge and years of experience in women’s surgical healthcare.',
    'We fully understand that post-delivery stage is a crucial on': 'We fully understand that post-delivery stage is a crucial one. Although many women and infants transition through this time without any problems; however, in some cases women or infants develop significant health issues. Women who need intensive monitoring and care are looked after by obstetricians and gynaecologists together with an ICU team. Post-delivery, your baby is transferred immediately to the well-baby nursery or the Neonatal Intensive Care Unit for highly specialised hospital care. Neonatologists, nurses and paediatricians look after newborns who need extra care.',
    'We understand that gynaecological health is often a sensitiv': 'We understand that gynaecological health is often a sensitive issue, whether related to irregular periods, sexual health or pregnancy-hence our team of obstetricians, gynaecologists and trained nurses provides personalised care.',
    'Gyane Laparoscopy Surgeries-We provide comprehensive facilit': 'Gyane Laparoscopy Surgeries-We provide gynaecological surgery, including laparoscopic procedures, supported by a skilled team.',
    'We have specialised health checkup packages for women. To kn': 'We have specialised health checkup packages for women. To know more about these packages, get in touch with us. Check our contact details here The unit also comprises of Labour Delivery Room. The rooms are designed in soft and soothing colors to fill a sense of peace. The unit also includes fully designed and equipped three modular OTs where all types of gynae and obs surgeries can be performed.',
    'Level 3 NICUs and SCBU backed by an experienced neonatologis': 'NICU and SCBU care from a neonatologist and paediatrician to take care of your newborn.',
    'With the introduction of advanced CT & MRI Services for chil': 'Neotia Bhagirathi Woman and Child Care Centre offers CT & MRI services for children and adults.',
    'The CT & MRI services now available in New Town are not just': 'Paediatric radiologists are on hand, along with anaesthesia support.',
}
# Case-study videos kept by round 1 (the removed ones had the old location in the thumbnail or title)
ROUND1_VIDEOS = {
    'obstetrics-gynaecology': ['dFZuTpWNjPE', 'S1iUQ7r_CXs'],
    'foetal-medicine': ['S1iUQ7r_CXs'],
    'neonatal-intensive-care': ['2IhjPKjd4k8', 'cqzBaVzwJM4', 'tIhQTCEjNLg', 'Wqca9wdXBto', 'COO0sWVBYeY'],
    'paediatric-surgery': ['_ldjjlUnFrc', 'ZtFJQ0lsyUU'],
}


class Node:
    def __init__(self, tag, attrs, parent):
        self.tag, self.attrs, self.parent, self.children = tag, dict(attrs), parent, []

    def cls(self):
        return self.attrs.get('class', '').split()

    def text(self):
        return norm(''.join(c if isinstance(c, str) else c.text() for c in self.children))

    def inner_html(self):
        out = []
        for c in self.children:
            if isinstance(c, str):
                out.append(escape(c, quote=False))
            elif c.tag == 'br':
                out.append('<br>')
            elif c.tag in ('strong', 'b', 'em', 'i', 'a', 'span', 'u'):
                tag = 'strong' if c.tag == 'b' else ('em' if c.tag == 'i' else c.tag)
                href = (' href="%s" target="_blank" rel="noopener"' % escape(c.attrs['href'])) if tag == 'a' and c.attrs.get('href') else ''
                out.append('<%s%s>%s</%s>' % (tag, href, c.inner_html(), tag))
            else:
                out.append(c.inner_html())
        return norm(''.join(out))

    def find_all(self, pred):
        res = []
        for c in self.children:
            if isinstance(c, Node):
                if pred(c):
                    res.append(c)
                res += c.find_all(pred)
        return res


def norm(s):
    return re.sub(r'\s+', ' ', s).strip()


VOID = {'br', 'img', 'input', 'meta', 'link', 'hr', 'source'}


class Tree(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node('root', [], None)
        self.cur = self.root
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ('svg', 'script', 'style'):
            self.skip += 1
            return
        if self.skip:
            return
        n = Node(tag, attrs, self.cur)
        self.cur.children.append(n)
        if tag not in VOID:
            self.cur = n

    def handle_startendtag(self, tag, attrs):
        if self.skip or tag in ('svg', 'script', 'style'):
            return
        self.cur.children.append(Node(tag, attrs, self.cur))

    def handle_endtag(self, tag):
        if tag in ('svg', 'script', 'style'):
            self.skip = max(0, self.skip - 1)
            return
        if self.skip:
            return
        n = self.cur
        while n is not None and n.tag != tag:
            n = n.parent
        if n is not None and n.parent is not None:
            self.cur = n.parent

    def handle_data(self, data):
        if self.skip:
            return
        self.cur.children.append(data)


def git_show(path):
    return subprocess.check_output(['git', 'show', 'HEAD:' + path], cwd=ROOT).decode('utf-8')


def round1(text_html):
    key = norm(unescape(re.sub(r'<[^>]+>', '', text_html)))[:60]
    return escape(ROUND1[key], quote=False) if key in ROUND1 else text_html


def youtube_id(url):
    m = re.search(r'(?:v=|youtu\.be/|embed/)([A-Za-z0-9_-]{6,})', url or '')
    return m.group(1) if m else ''


def extract(slug):
    src = git_show('views/%s.ejs' % slug)
    tree = Tree()
    tree.feed(src)
    root = tree.root

    # Old banner line -> lead paragraph of the overview
    lead = ''
    banner = root.find_all(lambda n: n.tag == 'section' and 'banner-sec' in n.cls())
    if banner:
        ps = banner[0].find_all(lambda n: n.tag == 'p')
        if ps:
            lead = ps[0].inner_html()

    panels = root.find_all(lambda n: n.tag == 'section' and 'panel' in n.cls())
    active = [p for p in panels if 'active' in p.cls()]
    hidden = [p for p in panels if 'active' not in p.cls()]
    excluded = []
    for h in hidden:
        h3 = h.find_all(lambda n: n.tag == 'h3')
        excluded.append('hidden panel "%s" (%d text segments)' % (h3[0].text() if h3 else '?', len([x for x in h.find_all(lambda n: n.tag in ('p', 'h5', 'li'))])))

    sections = []          # [{heading, blocks:[...]}]
    cur = {'heading': '', 'blocks': []}
    images = []
    original = []          # visible text segments, for the restore check

    def push_block(b):
        cur['blocks'].append(b)

    def last_items():
        if cur['blocks'] and cur['blocks'][-1]['type'] == 'items':
            return cur['blocks'][-1]
        b = {'type': 'items', 'items': []}
        push_block(b)
        return b

    def add_text(seg):
        t = norm(re.sub(r'<[^>]+>', ' ', seg))
        if t:
            original.append(t)

    def direct(node, tags):
        """descendants with one of `tags`, not descending into nested li / ul (which are walked separately)"""
        res = []
        for c in node.children:
            if not isinstance(c, Node):
                continue
            if c.tag in ('li', 'ul', 'ol', 'h4'):
                continue
            if c.tag in tags:
                res.append(c)
            res += direct(c, tags)
        return res

    def nested_rest(li):
        """h4 / ul / li / p nodes wrongly nested inside a li in the old markup: they belong to the flow"""
        return [c for c in li.children if isinstance(c, Node) and c.tag in ('h4', 'ul', 'ol', 'li')]

    def handle_li(li):
        nonlocal cur
        if 'speciality_banner_no' in li.cls():
            for im in direct(li, ('img',)):
                images.append(im.attrs.get('src', ''))
                push_block({'type': 'image', 'src': im.attrs.get('src', ''), 'alt': im.attrs.get('alt', '')})
            for p in direct(li, ('p',)):
                html = round1(p.inner_html())
                if html:
                    push_block({'type': 'p', 'html': html}); add_text(html)
            walk_list(nested_rest(li))
            return
        h5 = direct(li, ('h5',))
        ps = direct(li, ('p',))
        if h5:
            title = h5[0].inner_html()
            paras = [round1(p.inner_html()) for p in ps if p.text()]
            last_items()['items'].append({'title': title, 'paras': paras})
            add_text(title)
            for p in paras:
                add_text(p)
        elif ps:
            # li without a title: one paragraph = a list entry / untitled card; several strong-led paragraphs = one card each
            strong_led = [p for p in ps if p.children and isinstance(p.children[0], Node) and p.children[0].tag == 'strong']
            if len(ps) > 1 and len(strong_led) == len(ps):
                for p in ps:
                    title = p.children[0].inner_html()
                    rest = norm(''.join(escape(c, quote=False) if isinstance(c, str) else c.inner_html() for c in p.children[1:]))
                    last_items()['items'].append({'title': title, 'paras': [rest] if rest else []})
                    add_text(title)
                    add_text(rest)
            else:
                for p in ps:
                    html = round1(p.inner_html())
                    last_items()['items'].append({'title': '', 'paras': [html]})
                    add_text(html)
        else:
            t = norm(''.join(escape(c, quote=False) if isinstance(c, str) else ('' if c.tag in ('li', 'ul', 'ol', 'h4') else c.inner_html()) for c in li.children))
            if t:
                if cur['blocks'] and cur['blocks'][-1]['type'] == 'list':
                    cur['blocks'][-1]['items'].append(t)
                else:
                    push_block({'type': 'list', 'items': [t]})
                add_text(t)
        walk_list(nested_rest(li))

    def walk_list(nodes):
        tmp = Node('tmp', [], None)
        tmp.children = list(nodes)
        walk(tmp)

    def walk(node):
        nonlocal cur
        for c in node.children:
            if isinstance(c, str):
                continue
            tag, cls = c.tag, c.cls()
            if tag == 'h3':
                continue  # the page title (now the H1 in the hero)
            if tag == 'h4':
                if cur['heading'] or cur['blocks']:
                    sections.append(cur)
                cur = {'heading': c.inner_html(), 'blocks': []}
                add_text(c.inner_html())
                continue
            if tag == 'p':
                html = round1(c.inner_html())
                if html:
                    push_block({'type': 'p', 'html': html})
                    add_text(html)
                continue
            if tag == 'ul' or tag == 'ol':
                for x in c.children:
                    if not isinstance(x, Node):
                        continue
                    if x.tag == 'li':
                        handle_li(x)
                    else:
                        walk_list([x])
                continue
            if tag == 'li':
                handle_li(c)
                continue
            if tag == 'div' and 'oo1-item' in cls:
                t = c.inner_html()
                if cur['blocks'] and cur['blocks'][-1]['type'] == 'chips':
                    cur['blocks'][-1]['items'].append(t)
                else:
                    push_block({'type': 'chips', 'items': [t]})
                add_text(t)
                continue
            if tag == 'div' and 'cli001-item' in cls:
                t = norm(''.join(x if isinstance(x, str) else ('' if 'clients-icon' in x.cls() else x.text()) for x in c.children))
                if cur['blocks'] and cur['blocks'][-1]['type'] == 'chips':
                    cur['blocks'][-1]['items'].append(t)
                else:
                    push_block({'type': 'chips', 'items': [t]})
                add_text(t)
                continue
            if tag == 'img' and 'speciality_banner' in cls:
                images.append(c.attrs.get('src', ''))
                push_block({'type': 'image', 'src': c.attrs.get('src', ''), 'alt': c.attrs.get('alt', '')})
                continue
            if tag == 'section' and 'panel' in cls and 'active' not in cls:
                continue
            if tag == 'section' and ('doctors-sec' in cls or 'special-doctor-sec' in cls):
                continue
            walk(c)

    for p in active:
        walk(p)
    # "We have dedicated clinic for" strip outside the panel (NICU)
    for sec in root.find_all(lambda n: n.tag == 'section' and 'dedicated-clinic-sec' in n.cls()):
        walk(sec)
    if cur['heading'] or cur['blocks']:
        sections.append(cur)

    # Case-study videos (round-1 set only)
    media = []
    allowed = ROUND1_VIDEOS.get(slug, [])
    removed_videos = []
    heading = ''
    for sec in root.find_all(lambda n: n.tag == 'section' and 'doctors-sec' in n.cls()):
        h4 = sec.find_all(lambda n: n.tag == 'h4')
        if h4:
            heading = h4[0].text()
        for a in sec.find_all(lambda n: n.tag == 'a' and n.attrs.get('href', '').startswith('http')):
            vid = youtube_id(a.attrs.get('href'))
            thumb = ''
            for im in a.find_all(lambda n: n.tag == 'img'):
                thumb = im.attrs.get('src', '')
                break
            if vid in allowed:
                media.append({'type': 'video', 'src': 'https://www.youtube.com/watch?v=' + vid, 'thumb': thumb if thumb.startswith('/') else '/' + thumb})
            else:
                removed_videos.append(vid)

    data = {
        'slug': slug,
        'lead': lead,
        'sideImage': images[0] if images else '',
        'sections': sections,
        'mediaHeading': heading if media else '',
        'media': media,
        'excluded': excluded + (['videos removed in round 1: ' + ', '.join(removed_videos)] if removed_videos else []),
    }
    with open(os.path.join(OUT, slug + '.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    with open(os.path.join(OUT, slug + '.original.txt'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(([norm(re.sub(r'<[^>]+>', ' ', lead))] if lead else []) + original) + '\n')
    n_items = sum(len(b['items']) for s in sections for b in s['blocks'] if b['type'] in ('items', 'list', 'chips'))
    print('%-26s sections=%d items=%d paragraphs=%d images=%d videos=%d excluded=%s' % (
        slug, len(sections), n_items, sum(1 for s in sections for b in s['blocks'] if b['type'] == 'p'), len(images), len(media), '; '.join(data['excluded'])))


for slug in PAGES:
    extract(slug)
