/* Round 21 fix: homepage speciality cards on phones (below 768px) are a horizontal
   swipe row (CSS: brand.css "Homepage speciality cards"). This adds the dot
   indicators that follow the scroll, and scrolls a card into view when it receives
   keyboard focus. Dots are indicators only (aria-hidden): every card is itself a
   focusable link. Rows with a single card get no dots. Tablet and desktop: the dots
   are hidden by CSS and nothing here changes the layout.
   Round 21 (awards): the homepage Awards row uses the same swipe row and dots
   (brand.css "Awards section"); its cards are not focusable, so only the dots apply. */
(function () {
    'use strict';
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

    function setup(row) {
        var cards = Array.prototype.slice.call(row.children);
        if (cards.length < 2) return;

        var dots = document.createElement('div');
        dots.className = 'spl-dots';
        dots.setAttribute('aria-hidden', 'true');
        cards.forEach(function (c, i) {
            var d = document.createElement('span');
            d.className = 'spl-dots__dot' + (i === 0 ? ' is-active' : '');
            dots.appendChild(d);
        });
        row.parentNode.insertBefore(dots, row.nextSibling);
        var dotEls = Array.prototype.slice.call(dots.children);

        // Active dot = the card whose left edge is nearest the row's snap start;
        // at the far end the last card wins (it may never reach the start).
        function update() {
            var max = row.scrollWidth - row.clientWidth;
            var idx;
            if (max > 0 && row.scrollLeft >= max - 2) {
                idx = cards.length - 1;
            } else {
                var start = row.getBoundingClientRect().left + parseFloat(getComputedStyle(row).scrollPaddingLeft || 0);
                var best = Infinity;
                idx = 0;
                cards.forEach(function (c, i) {
                    var dist = Math.abs(c.getBoundingClientRect().left - start);
                    if (dist < best) { best = dist; idx = i; }
                });
            }
            dotEls.forEach(function (d, i) { d.classList.toggle('is-active', i === idx); });
        }
        var queued = false;
        row.addEventListener('scroll', function () {
            if (queued) return;
            queued = true;
            window.requestAnimationFrame(function () { queued = false; update(); });
        }, { passive: true });
        window.addEventListener('resize', update);

        // Keyboard: bring the focused card fully into view inside the row.
        row.addEventListener('focusin', function (e) {
            if (row.scrollWidth <= row.clientWidth) return; // not a scroll row at this width
            var card = e.target.closest('.spl');
            if (!card) return;
            card.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduced.matches ? 'auto' : 'smooth' });
        });
    }

    function init() {
        var rows = document.querySelectorAll('#home-page .about-tab-section .about-cards, #home-page .awards-section .awards-row');
        Array.prototype.forEach.call(rows, setup);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
