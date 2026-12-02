/*
 * Site search autocomplete (reports/search.md, Step 7). ONE dropdown component for every search box:
 * the homepage hero and the find-a-doctor hero (#searchform), the sticky action bar and the mobile search panel,
 * and the /search page's own box: every form marked [data-site-search] with [data-search-input] and
 * [data-search-suggestions]. Results come from /form-sub/search_suggestions.php (lib/search).
 *
 * - suggests from 2 characters, 140 ms debounce, stale requests cancelled (AbortController + sequence number)
 * - compact loader row while a request is in flight; one compact row when nothing matches
 * - grouped under Specialities / Doctors / Events / Pages, up to 5 results, best first; doctors with photo
 * - "Did you mean: X?" as a clickable row when there is no strong match; "Showing results for X" when the
 *   query was corrected; the last row is always "See all results for '…'"
 * - closes on Esc, on a click outside, and when the field is cleared (× or backspace)
 * - on phones the panel is fixed to the viewport with 16 px side margins, capped at 50 vh and kept clear of the
 *   bottom button bar
 * - WAI-ARIA combobox: role=combobox + listbox + option, aria-activedescendant, Arrow keys / Enter / Esc,
 *   result count announced in a live region
 */
(function () {
    'use strict';
    var MIN_CHARS = 2, DEBOUNCE = 140;
    var GROUP_LABELS = { speciality: 'Specialities', doctor: 'Doctors', event: 'Events', page: 'Pages' };
    var uid = 0;

    function el(tag, cls, text) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }
    function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
    function isPhone() { return window.matchMedia('(max-width: 767px)').matches; }

    // Title with the matched words in <strong>
    function highlighted(title, matched, query) {
        var words = (matched && matched.length ? matched : query.split(/\s+/)).filter(function (w) { return w && w.length >= 2; });
        var frag = document.createDocumentFragment();
        if (!words.length) { frag.appendChild(document.createTextNode(title)); return frag; }
        var re = new RegExp('(' + words.map(escapeRe).join('|') + ')', 'ig');
        var last = 0, m;
        while ((m = re.exec(title)) !== null) {
            if (m.index > last) frag.appendChild(document.createTextNode(title.slice(last, m.index)));
            frag.appendChild(el('strong', null, m[0]));
            last = m.index + m[0].length;
            if (!m[0].length) re.lastIndex++;
        }
        if (last < title.length) frag.appendChild(document.createTextNode(title.slice(last)));
        return frag;
    }

    function initSiteSearch(form, input, box, trendingBox, initialDiv) {
        if (!form || !input || !box || input.dataset.siteSearchReady) return;
        input.dataset.siteSearchReady = '1';
        var id = 'ss' + (++uid);
        var listId = box.id || (box.id = id + '-list');
        var timer = null, controller = null, seq = 0, options = [], active = -1, isOpen = false;

        // ARIA combobox wiring
        input.setAttribute('role', 'combobox');
        input.setAttribute('aria-autocomplete', 'list');
        input.setAttribute('aria-expanded', 'false');
        input.setAttribute('aria-controls', listId);
        input.setAttribute('aria-haspopup', 'listbox');
        box.setAttribute('role', 'listbox');
        if (!box.getAttribute('aria-label')) box.setAttribute('aria-label', 'Search suggestions');
        var live = el('div', 'visually-hidden');
        live.setAttribute('aria-live', 'polite');
        live.setAttribute('aria-atomic', 'true');
        form.appendChild(live);

        function announce(text) { live.textContent = ''; setTimeout(function () { live.textContent = text; }, 50); }

        function setActive(i) {
            options.forEach(function (o) { o.classList.remove('is-active'); o.setAttribute('aria-selected', 'false'); });
            active = i;
            if (i >= 0 && options[i]) {
                options[i].classList.add('is-active');
                options[i].setAttribute('aria-selected', 'true');
                input.setAttribute('aria-activedescendant', options[i].id);
                if (options[i].scrollIntoView) options[i].scrollIntoView({ block: 'nearest' });
            } else {
                input.removeAttribute('aria-activedescendant');
            }
        }

        // Placement: same width as the visual input box (the pill form when the input itself is borderless), aligned to its
        // left edge, 8 px below it. Phones: 16 px side margins, capped at 50 vh and kept clear of the bottom button bar.
        // Absolute positioning throughout (a transformed ancestor in the hero would break position: fixed).
        function place() {
            var formRect = form.getBoundingClientRect();
            var bare = getComputedStyle(input).backgroundColor === 'rgba(0, 0, 0, 0)' || getComputedStyle(input).backgroundColor === 'transparent';
            var anchor = (bare ? form : input).getBoundingClientRect();
            box.style.top = (anchor.bottom - formRect.top + 8) + 'px';
            box.style.marginTop = '0';
            box.style.right = 'auto';
            if (isPhone()) {
                box.style.left = (16 - formRect.left) + 'px';
                box.style.width = (window.innerWidth - 32) + 'px';
                var bar = document.querySelector('.mobile-action-bar');
                var barH = bar && getComputedStyle(bar).display !== 'none' && getComputedStyle(bar).visibility !== 'hidden' ? bar.getBoundingClientRect().height : 0;
                var avail = window.innerHeight - (anchor.bottom + 8) - barH - 8;
                box.style.maxHeight = Math.max(140, Math.min(420, window.innerHeight * 0.5, avail)) + 'px';
            } else {
                box.style.left = (anchor.left - formRect.left) + 'px';
                box.style.width = anchor.width + 'px';
                box.style.maxHeight = '';
            }
        }

        function open() {
            isOpen = true;
            box.style.display = 'block';
            form.classList.add('is-open');
            input.setAttribute('aria-expanded', 'true');
            if (trendingBox) trendingBox.style.display = 'none';
            place();
        }
        function close() {
            isOpen = false;
            box.style.display = 'none';
            form.classList.remove('is-open');
            input.setAttribute('aria-expanded', 'false');
            if (trendingBox) trendingBox.style.display = 'none';
            setActive(-1);
        }
        function clear() {
            box.innerHTML = '';
            options = [];
            setActive(-1);
        }
        function showTrending() {
            if (trendingBox && !input.value.trim()) { trendingBox.style.display = 'block'; }
        }

        function option(href, cls) {
            var a = el('a', 'ss-option' + (cls ? ' ' + cls : ''));
            a.href = href;
            a.id = id + '-opt-' + options.length;
            a.setAttribute('role', 'option');
            a.setAttribute('aria-selected', 'false');
            a.tabIndex = -1;
            a.addEventListener('mousemove', function () { var i = options.indexOf(a); if (i !== active) setActive(i); });
            options.push(a);
            return a;
        }

        function showLoading(query) {
            if (options.length) return;           // keep the previous list on screen while the next one loads
            clear();
            var row = el('p', 'ss-note ss-loading');
            row.setAttribute('role', 'presentation');
            row.appendChild(el('i', 'fa-solid fa-circle-notch fa-spin'));
            row.appendChild(el('span', null, 'Searching'));
            row.appendChild(document.createTextNode(' “' + query + '”…'));
            box.appendChild(row);
            open();
        }

        function render(data, query) {
            clear();
            var count = 0;
            var searchUrl = data.searchUrl || ('/search?q=' + encodeURIComponent(query));
            // corrected query banner
            if (data.corrected && data.corrected.to) {
                var corr = el('p', 'ss-note ss-corrected');
                corr.setAttribute('role', 'presentation');
                corr.appendChild(el('span', null, 'Showing results for'));
                corr.appendChild(document.createTextNode(' '));
                corr.appendChild(el('strong', null, data.corrected.to));
                box.appendChild(corr);
            }
            // Other readings of the query ("Did you mean: Gynaecology · Goenka"), each a link to that exact search
            if (data.spellings && data.spellings.length && data.mode !== 'dym') {
                var sp = el('p', 'ss-note ss-spellings');
                sp.setAttribute('role', 'presentation');
                sp.appendChild(el('span', null, 'Did you mean'));
                sp.appendChild(document.createTextNode(': '));
                data.spellings.forEach(function (s, i) {
                    if (i) sp.appendChild(document.createTextNode(' \u00B7 '));
                    var a = el('a', null, s.text);
                    a.href = s.url;
                    sp.appendChild(a);
                });
                box.appendChild(sp);
            }
            // Did you mean (when no strong match): a clickable row per candidate
            if (data.mode === 'dym' && data.didYouMean) {
                var cands = (data.alternatives && data.alternatives.length > 1) ? data.alternatives : [{ title: data.didYouMean, url: data.didYouMeanUrl }];
                cands.forEach(function (c) {
                    if (!c.url) return;
                    var a = option(c.url, 'ss-dym');
                    a.appendChild(el('i', 'fa-solid fa-wand-magic-sparkles ss-option__icon'));
                    var txt = el('span', 'ss-option__text ss-option__text--inline');
                    txt.appendChild(el('span', 'ss-dym__label', 'Did you mean'));
                    txt.appendChild(document.createTextNode(' '));
                    txt.appendChild(el('strong', null, c.title));
                    txt.appendChild(document.createTextNode('?'));
                    a.appendChild(txt);
                    box.appendChild(a);
                    count++;
                });
            }
            // grouped results, best first
            (data.groups || []).forEach(function (g) {
                if (!g.items || !g.items.length) return;
                var wrap = el('div', 'ss-group');
                wrap.setAttribute('role', 'group');
                var h = el('p', 'ss-group__title', GROUP_LABELS[g.type] || g.label || '');
                h.id = id + '-g-' + g.type;
                wrap.setAttribute('aria-labelledby', h.id);
                wrap.appendChild(h);
                g.items.forEach(function (item) {
                    var a = option(item.url, 'ss-option--' + g.type);
                    if (g.type === 'doctor') {
                        var img = el('img', 'ss-option__img');
                        img.src = item.image || '/img/about-img.png';
                        img.alt = '';
                        img.width = 40; img.height = 40; img.loading = 'lazy';
                        img.onerror = function () { this.src = '/img/about-img.png'; };
                        a.appendChild(img);
                    } else if (g.type === 'speciality' && item.icon) {
                        var ic = el('img', 'ss-option__icon-img');
                        ic.src = item.icon; ic.alt = ''; ic.width = 28; ic.height = 28; ic.loading = 'lazy';
                        a.appendChild(ic);
                    } else {
                        a.appendChild(el('i', (g.type === 'event' ? 'fa-regular fa-calendar' : 'fa-regular fa-file-lines') + ' ss-option__icon'));
                    }
                    var text = el('span', 'ss-option__text');
                    var title = el('span', 'ss-option__title');
                    title.appendChild(highlighted(item.title, item.matched, query));
                    text.appendChild(title);
                    if (item.subtitle) text.appendChild(el('small', 'ss-option__sub', item.subtitle));
                    a.appendChild(text);
                    wrap.appendChild(a);
                    count++;
                });
                box.appendChild(wrap);
            });
            if (!count) {
                // nothing at all: ONE compact row that also leads to the full search
                var none = option(searchUrl, 'ss-more ss-none');
                none.appendChild(el('i', 'fa-solid fa-magnifying-glass ss-option__icon'));
                var nt = el('span', 'ss-option__text ss-option__text--inline');
                nt.appendChild(el('span', null, 'No results for'));
                nt.appendChild(document.createTextNode(' “' + query + '”. '));
                nt.appendChild(el('strong', null, 'See all results'));
                none.appendChild(nt);
                box.appendChild(none);
            } else {
                // last row: full results page
                var more = option(searchUrl, 'ss-more');
                more.appendChild(el('i', 'fa-solid fa-magnifying-glass ss-option__icon'));
                var mt = el('span', 'ss-option__text ss-option__text--inline');
                mt.appendChild(el('span', null, 'See all results for'));
                mt.appendChild(document.createTextNode(' “' + query + '”'));
                more.appendChild(mt);
                box.appendChild(more);
            }
            open();
            announce(count ? count + ' suggestions for ' + query + (data.mode === 'dym' ? ', including did you mean ' + data.didYouMean : '') : 'No results for ' + query);
        }

        function fetchSuggestions(query) {
            if (controller) controller.abort();
            controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
            var mySeq = ++seq;
            showLoading(query);
            fetch('/form-sub/search_suggestions.php?keyword=' + encodeURIComponent(query), { signal: controller ? controller.signal : undefined, headers: { 'Accept': 'application/json' } })
                .then(function (r) { return r.json(); })
                .then(function (data) {
                    if (mySeq !== seq || input.value.trim() !== query) return;   // stale
                    render(data, query);
                })
                .catch(function (err) {
                    if (err && err.name === 'AbortError') return;
                    console.error('Search suggestions error:', err);
                    if (mySeq === seq) close();
                });
        }

        function onInput() {
            var query = input.value.trim();
            clearTimeout(timer);
            if (initialDiv) initialDiv.style.display = query ? 'none' : 'block';
            if (query.length < MIN_CHARS) {
                if (controller) controller.abort();
                seq++;
                clear();
                close();
                if (!query.length) showTrending();
                return;
            }
            timer = setTimeout(function () { fetchSuggestions(query); }, DEBOUNCE);
        }

        input.addEventListener('focus', function () { if (!isOpen) showTrending(); });
        input.addEventListener('input', onInput);
        input.addEventListener('search', onInput);   // the field's own × clear button
        input.addEventListener('keydown', function (e) {
            var hasOptions = isOpen && options.length;
            if (e.key === 'ArrowDown') { if (!hasOptions) { if (input.value.trim().length >= MIN_CHARS) fetchSuggestions(input.value.trim()); return; } e.preventDefault(); setActive(active < options.length - 1 ? active + 1 : 0); }
            else if (e.key === 'ArrowUp') { if (!hasOptions) return; e.preventDefault(); setActive(active > 0 ? active - 1 : options.length - 1); }
            else if (e.key === 'Home' && hasOptions) { e.preventDefault(); setActive(0); }
            else if (e.key === 'End' && hasOptions) { e.preventDefault(); setActive(options.length - 1); }
            else if (e.key === 'Escape') { close(); }
            else if (e.key === 'Enter' && hasOptions && active >= 0) { e.preventDefault(); window.location.href = options[active].href; }
        });
        document.addEventListener('click', function (e) {
            if (!form.contains(e.target) && !(trendingBox && trendingBox.contains(e.target))) close();
        });
        window.addEventListener('resize', function () { if (isOpen) place(); });
        // Every submitted search goes to the results page, which uses the same engine
        form.addEventListener('submit', function (e) {
            var val = input.value.trim();
            e.preventDefault();
            window.location.href = val ? '/search?q=' + encodeURIComponent(val) : '/find-a-doctor';
        });
    }

    // Results page: groups longer than 12 start folded behind a "Show all" button
    document.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-show-all]');
        if (!btn) return;
        var list = document.getElementById(btn.getAttribute('data-show-all'));
        if (!list) return;
        list.querySelectorAll('.is-folded').forEach(function (li) { li.classList.remove('is-folded'); });
        btn.remove();
    });

    document.addEventListener('DOMContentLoaded', function () {
        document.querySelectorAll('[data-site-search]').forEach(function (f) {
            var hero = f.id === 'searchform';
            initSiteSearch(f, f.querySelector('[data-search-input]'), f.querySelector('[data-search-suggestions]'),
                hero ? document.getElementById('trendingBox') : null, hero ? document.getElementById('initial_srch_div') : null);
        });
    });
    window.initSiteSearch = initSiteSearch;
})();
