/*
 * Layout plan for restored speciality content (Round 3): departments[].content ->
 * { intro, flow, tabsHeading, sectionCount }. Pure: never mutates the data object.
 * - intro: the heading-less first section (overview), minus the "Our Specialised Services include:" line when
 *   that line becomes the heading of a tabs block
 * - flow: the remaining sections in order; 3 or more consecutive card-only sections are grouped as { tabs: [...] }
 * - sectionCount: sections the template will render (overview + flow parts + case studies), for the
 *   white / grey alternation to continue correctly after the partial
 */
function layout(content, fallbackHeading) {
    const sections = (content && content.sections ? content.sections : []).map(s => ({ heading: s.heading || '', blocks: (s.blocks || []).slice() }));
    const intro = sections.length && !sections[0].heading ? sections.shift() : { heading: '', blocks: [] };
    const isCardOnly = s => s.heading && s.blocks.length && s.blocks.every(b => b.type === 'items' || b.type === 'image');
    const flow = [];
    for (let i = 0; i < sections.length;) {
        let j = i;
        while (j < sections.length && isCardOnly(sections[j])) j++;
        if (j - i >= 3) { flow.push({ tabs: sections.slice(i, j) }); i = j; }
        else { flow.push(sections[i]); i++; }
    }
    let tabsHeading = '';
    const last = intro.blocks[intro.blocks.length - 1];
    if (flow.length && flow[0].tabs && last && last.type === 'p' && /:\s*$/.test(String(last.html).replace(/<[^>]+>/g, ''))) {
        tabsHeading = String(last.html).replace(/<[^>]+>/g, '').trim();
        intro.blocks = intro.blocks.slice(0, -1);
    }
    const media = (content && content.media) || [];
    return { intro, flow, tabsHeading: tabsHeading || fallbackHeading || '', sectionCount: 1 + flow.length + (media.length ? 1 : 0) };
}

module.exports = { layout };
