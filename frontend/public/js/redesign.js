/**
 * Round 22 (approved redesign) page behaviour.
 *
 * Three interactions, all from docs/DESIGN_SYSTEM.md section 6:
 *   filter chips   one pressed at a time; the unmatched cards dim instead of disappearing, so
 *                  the grid never reflows and the caption appears only while a filter is on.
 *   tab panels     one selected at a time, with the arrow-key and Home/End behaviour expected
 *                  of a tablist.
 *   accordion      one row open at a time; clicking the open row closes it.
 *
 * State lives in ARIA attributes (aria-pressed, aria-selected, aria-expanded) and in the
 * data-rd-open / hidden attributes, which is exactly what css/redesign.css styles on. There is
 * no separate "is-active" class to drift out of step with what assistive technology is told.
 *
 * Loaded with `defer` from partials/speciality/v5/body.ejs. An external file, so the page needs
 * no inline script and the Content-Security-Policy does not have to allow one.
 * Every block is optional: a page without chips, tabs or an accordion simply has nothing to wire.
 */
(function () {
    'use strict';

    /* ---------------------------------------------------------------- filter chips */
    document.querySelectorAll('[data-rd-filter]').forEach(function (group) {
        var chips = Array.prototype.slice.call(group.querySelectorAll('[data-rd-chip]'));
        if (!chips.length) return;
        var note = group.querySelector('[data-rd-filter-note]');
        // The cards this group filters sit in the section, not inside the chip group.
        var section = group.closest('section') || document;
        // Each card declares which category it belongs to in data-rd-key; a chip's data-rd-chip
        // is matched against it. 'all' is the reserved id that clears the filter. A card may list
        // several categories, separated by spaces.
        var cards = Array.prototype.slice.call(section.querySelectorAll('[data-rd-key]'));

        function apply(id) {
            chips.forEach(function (c) { c.setAttribute('aria-pressed', String(c.getAttribute('data-rd-chip') === id)); });
            var filtering = id !== 'all';
            cards.forEach(function (card) {
                var keys = (card.getAttribute('data-rd-key') || '').split(/\s+/);
                var match = keys.indexOf(id) !== -1;
                card.classList.toggle('rd-cond--hl', filtering && match);
                card.classList.toggle('rd-cond--dim', filtering && !match);
            });
            if (note) note.hidden = !filtering;
        }

        chips.forEach(function (chip) {
            chip.addEventListener('click', function () { apply(chip.getAttribute('data-rd-chip')); });
        });
    });

    /* ----------------------------------------------------------------- tab panels */
    document.querySelectorAll('[data-rd-tabs]').forEach(function (wrap) {
        var tabs = Array.prototype.slice.call(wrap.querySelectorAll('[role="tab"]'));
        if (!tabs.length) return;

        function select(tab, focus) {
            tabs.forEach(function (t) {
                var on = t === tab;
                t.setAttribute('aria-selected', String(on));
                t.tabIndex = on ? 0 : -1;
                var panel = document.getElementById(t.getAttribute('aria-controls'));
                if (panel) panel.hidden = !on;
                // A tab may also show and hide a second element elsewhere in the section
                // (About Us: the count beside the list). data-rd-also names it by id.
                var also = document.getElementById(t.getAttribute('data-rd-also') || '');
                if (also) also.hidden = !on;
            });
            if (focus) tab.focus();
        }

        tabs.forEach(function (tab, i) {
            tab.addEventListener('click', function () { select(tab, false); });
            tab.addEventListener('keydown', function (e) {
                var next = null;
                if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = tabs[(i + 1) % tabs.length];
                else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = tabs[(i - 1 + tabs.length) % tabs.length];
                else if (e.key === 'Home') next = tabs[0];
                else if (e.key === 'End') next = tabs[tabs.length - 1];
                if (next) { e.preventDefault(); select(next, true); }
            });
        });
    });

    /* ------------------------------------------------------------------ accordion */
    document.querySelectorAll('[data-rd-accordion]').forEach(function (list) {
        var items = Array.prototype.slice.call(list.querySelectorAll('.rd-sg-item'));
        if (!items.length) return;

        items.forEach(function (item) {
            var btn = item.querySelector('.rd-sg-btn');
            var more = item.querySelector('.rd-sg-more');
            if (!btn || !more) return;
            btn.addEventListener('click', function () {
                var wasOpen = btn.getAttribute('aria-expanded') === 'true';
                items.forEach(function (other) {
                    var b = other.querySelector('.rd-sg-btn');
                    var m = other.querySelector('.rd-sg-more');
                    if (!b || !m) return;
                    var open = other === item && !wasOpen;   // clicking the open row closes it
                    b.setAttribute('aria-expanded', String(open));
                    other.setAttribute('data-rd-open', String(open));
                    m.hidden = !open;
                });
            });
        });
    });
}());
