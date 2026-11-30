/**
 * Round 2 / 3 front-end behaviour (speciality template, booking form, homepage care slider, doctor profile).
 * - .reveal: subtle reveal-on-scroll, switched off under prefers-reduced-motion (and when IntersectionObserver is missing)
 * - Booking form (views/partials/booking-form.ejs): Back button, reCAPTCHA stub, doctor pre-selection kept through
 *   step 2, Quick Booking buttons ([data-quick-book]) that pre-select the department + doctor in the page form
 * - Sliders ([data-care-slider], [data-hero-slider]): arrows, dots, pause, swipe; pause on hover/focus; no autoplay
 *   with reduced motion; inactive slides inert
 * - Tabs: alternative speciality layout ([data-sp-tabs]) and restored content ([data-ctabs]: tabs on desktop,
 *   accordion on mobile); Owl init for doctor and award carousels
 */
(function () {
    'use strict';

    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // reCAPTCHA v3 isn't loaded until a Raipur key is issued: custom_form.js can run without it
    if (typeof window.grecaptcha === 'undefined') {
        window.grecaptcha = { ready: function (cb) { cb(); }, execute: function () { return Promise.resolve('dummy_recaptcha_ok'); } };
    }

    // ----- Reveal on scroll
    var revealItems = document.querySelectorAll('.reveal');
    if (reduceMotion || !('IntersectionObserver' in window)) {
        revealItems.forEach(function (el) { el.classList.add('is-visible'); });
    } else {
        var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) {
                if (e.isIntersecting) { e.target.classList.add('is-visible'); io.unobserve(e.target); }
            });
        }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
        revealItems.forEach(function (el) { io.observe(el); });
        // Anything in or near the first screen shows at once; everything else after a short grace period or before printing
        var fold = window.innerHeight * 1.3;
        revealItems.forEach(function (el) { if (el.getBoundingClientRect().top < fold) el.classList.add('is-visible'); });
        var showAll = function () { revealItems.forEach(function (el) { el.classList.add('is-visible'); }); };
        setTimeout(showAll, 1200);
        window.addEventListener('beforeprint', showAll);
    }

    // ----- Booking form
    var form = document.querySelector('[data-booking-form]');
    var deptSelect = document.getElementById('department');
    var doctorSelect = document.getElementById('consultant');

    function hasOption(select, value) {
        return !!select && Array.prototype.some.call(select.options, function (o) { return o.value === value; });
    }
    function selectDoctor(value) {
        if (!doctorSelect || !value) return false;
        if (hasOption(doctorSelect, value)) { doctorSelect.value = value; doctorSelect.dispatchEvent(new Event('change', { bubbles: true })); return true; }
        return false;
    }

    var backBtn = document.getElementById('step2-back-btn');
    if (backBtn) {
        backBtn.addEventListener('click', function () {
            document.getElementById('booking-step-2').style.display = 'none';
            document.getElementById('booking-step-1').style.display = 'block';
            var ind1 = document.getElementById('step-indicator-1');
            var ind2 = document.getElementById('step-indicator-2');
            if (ind1) { ind1.classList.add('active'); ind1.classList.remove('done'); var dot = ind1.querySelector('.step-dot'); if (dot) dot.textContent = '1'; }
            if (ind2) ind2.classList.remove('active');
            var first = document.getElementById('fname');
            if (first) first.focus();
        });
    }

    // The department change handler (custom_form.js) reloads the doctor list by AJAX; re-apply the chosen doctor
    if (form && doctorSelect && 'MutationObserver' in window) {
        new MutationObserver(function () {
            var want = form.getAttribute('data-preselect-doctor');
            if (want) selectDoctor(want);
        }).observe(doctorSelect, { childList: true });
    }

    // Quick Booking: pre-select department + doctor in the page's form and scroll to it
    document.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-quick-book]');
        if (!btn || !form) return; // no form on this page: the link opens /book-an-appointment?doctor=
        e.preventDefault();
        var doctor = btn.getAttribute('data-quick-book');
        var dept = btn.getAttribute('data-quick-book-dept');
        form.setAttribute('data-preselect-doctor', doctor);
        if (dept && deptSelect && deptSelect.value !== dept && hasOption(deptSelect, dept)) {
            deptSelect.value = dept;
            if (window.jQuery) window.jQuery(deptSelect).trigger('change');
            else deptSelect.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
            selectDoctor(doctor);
        }
        form.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
        var step = Array.prototype.find.call(form.querySelectorAll('.booking-step'), function (s) { return s.style.display !== 'none'; });
        var field = step && step.querySelector('input:not([type="hidden"]), select');
        if (field) setTimeout(function () { field.focus({ preventScroll: true }); }, reduceMotion ? 0 : 450);
    });

    // "Book An Appointment" in the sticky action bar / CTA band: on pages whose form is pre-selected (doctor page),
    // put the department and the doctor back before the scroll (action-bar.js does the scrolling)
    document.addEventListener('click', function (e) {
        var link = e.target.closest('[data-booking-link]');
        if (!link || !form) return;
        var dept = form.getAttribute('data-preselect-dept');
        var doctor = form.getAttribute('data-preselect-doctor');
        if (dept && deptSelect && hasOption(deptSelect, dept) && deptSelect.value !== dept) {
            deptSelect.value = dept;
            if (window.jQuery) window.jQuery(deptSelect).trigger('change'); else deptSelect.dispatchEvent(new Event('change', { bubbles: true }));
        } else if (doctor) {
            selectDoctor(doctor);
        }
    });

    // ----- Sliders (homepage care slider, Rainbow Bridge / events slider)
    function initSlider(root, slideSel, interval) {
        var slides = Array.prototype.slice.call(root.querySelectorAll(slideSel));
        if (slides.length < 2) return;
        var dots = Array.prototype.slice.call(root.querySelectorAll('[data-slider-dot], [data-hero-dot]'));
        var live = root.querySelector('[data-slider-live], [data-hero-live]');
        var pauseBtn = root.querySelector('[data-slider-pause], [data-hero-pause]');
        var prev = root.querySelector('[data-slider-prev], [data-hero-prev]');
        var next = root.querySelector('[data-slider-next], [data-hero-next]');
        var index = 0, timer = null, userPaused = false, hovering = false, focused = false;

        function show(n, announce) {
            slides[index].classList.remove('is-active');
            slides[index].setAttribute('aria-hidden', 'true');
            slides[index].inert = true;
            index = (n + slides.length) % slides.length;
            slides[index].classList.add('is-active');
            slides[index].removeAttribute('aria-hidden');
            slides[index].inert = false;
            dots.forEach(function (d, k) { d.setAttribute('aria-selected', String(k === index)); d.setAttribute('tabindex', k === index ? '0' : '-1'); });
            if (live && announce) live.textContent = 'Slide ' + (index + 1) + ' of ' + slides.length;
        }
        function stop() { if (timer) { clearInterval(timer); timer = null; } }
        function start() {
            stop();
            if (reduceMotion || userPaused || hovering || focused || document.hidden) return;
            timer = setInterval(function () { show(index + 1, false); }, interval);
        }
        function setPaused(p) {
            userPaused = p;
            if (pauseBtn) {
                pauseBtn.setAttribute('aria-pressed', String(p));
                pauseBtn.setAttribute('aria-label', p ? 'Play' : 'Pause');
                var icon = pauseBtn.querySelector('i');
                if (icon) icon.className = p ? 'fa-solid fa-play' : 'fa-solid fa-pause';
            }
            start();
        }

        slides.forEach(function (s, k) { if (k !== index) s.inert = true; });
        if (prev) prev.addEventListener('click', function () { show(index - 1, true); start(); });
        if (next) next.addEventListener('click', function () { show(index + 1, true); start(); });
        dots.forEach(function (d) {
            d.addEventListener('click', function () { show(Number(d.getAttribute('data-slider-dot') || d.getAttribute('data-hero-dot')), true); start(); });
            d.addEventListener('keydown', function (e) {
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    e.preventDefault();
                    show(index + (e.key === 'ArrowRight' ? 1 : -1), true);
                    dots[index].focus();
                    start();
                }
            });
        });
        // Arrow keys anywhere in the slider (not inside a field) also move it
        root.addEventListener('keydown', function (e) {
            if (e.target.closest('input, select, textarea, [role="tab"]')) return;
            if (e.key === 'ArrowRight') { show(index + 1, true); start(); }
            if (e.key === 'ArrowLeft') { show(index - 1, true); start(); }
        });
        if (pauseBtn) pauseBtn.addEventListener('click', function () { setPaused(!userPaused); });
        root.addEventListener('mouseenter', function () { hovering = true; stop(); });
        root.addEventListener('mouseleave', function () { hovering = false; start(); });
        root.addEventListener('focusin', function () { focused = true; stop(); });
        root.addEventListener('focusout', function () { setTimeout(function () { focused = root.contains(document.activeElement); start(); }); });
        document.addEventListener('visibilitychange', start);

        // Swipe on touch / pen: a horizontal move of 40px or more changes the slide
        var startX = null, startY = null;
        root.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse') return; startX = e.clientX; startY = e.clientY; }, { passive: true });
        root.addEventListener('pointerup', function (e) {
            if (startX === null) return;
            var dx = e.clientX - startX, dy = e.clientY - startY;
            startX = startY = null;
            if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) { show(index + (dx < 0 ? 1 : -1), true); start(); }
        }, { passive: true });
        root.addEventListener('pointercancel', function () { startX = startY = null; });

        if (reduceMotion && pauseBtn) { userPaused = true; pauseBtn.setAttribute('aria-pressed', 'true'); pauseBtn.setAttribute('aria-label', 'Play'); var ic = pauseBtn.querySelector('i'); if (ic) ic.className = 'fa-solid fa-play'; }
        start();
    }
    document.querySelectorAll('[data-care-slider]').forEach(function (root) { initSlider(root, '.care-slide', 6000); });
    document.querySelectorAll('[data-rb-slider]').forEach(function (root) { initSlider(root, '.rb-slide', 6000); });
    document.querySelectorAll('[data-hero-slider]').forEach(function (root) { initSlider(root, '.hero__slide', 7000); });

    // ----- Tabs (alternative speciality layout)
    document.querySelectorAll('[data-sp-tabs]').forEach(function (root) {
        var tabs = Array.prototype.slice.call(root.querySelectorAll('[role="tab"]'));
        var panels = Array.prototype.slice.call(root.querySelectorAll('[role="tabpanel"]'));
        function activate(tab, focus) {
            tabs.forEach(function (t) { var on = t === tab; t.setAttribute('aria-selected', String(on)); t.setAttribute('tabindex', on ? '0' : '-1'); });
            panels.forEach(function (p) { p.hidden = p.id !== tab.getAttribute('aria-controls'); });
            if (focus) tab.focus();
        }
        tabs.forEach(function (tab, i) {
            tab.addEventListener('click', function () { activate(tab, false); });
            tab.addEventListener('keydown', function (e) {
                var n = null;
                if (e.key === 'ArrowRight') n = tabs[(i + 1) % tabs.length];
                if (e.key === 'ArrowLeft') n = tabs[(i - 1 + tabs.length) % tabs.length];
                if (e.key === 'Home') n = tabs[0];
                if (e.key === 'End') n = tabs[tabs.length - 1];
                if (n) { e.preventDefault(); activate(n, true); }
            });
        });
        var hashTab = location.hash && root.querySelector('[aria-controls="panel-' + location.hash.slice(1) + '"]');
        if (hashTab) activate(hashTab, false);
    });

    // ----- Restored content: tabs on desktop, accordion on mobile ([data-ctabs])
    var mqAccordion = window.matchMedia('(max-width: 767px)');
    document.querySelectorAll('[data-ctabs]').forEach(function (root) {
        var tabs = Array.prototype.slice.call(root.querySelectorAll('.ctabs__tab'));
        var items = Array.prototype.slice.call(root.querySelectorAll('.ctabs__item'));
        var panels = items.map(function (it) { return it.querySelector('.ctabs__panel'); });
        var accBtns = items.map(function (it) { return it.querySelector('.ctabs__acc-btn'); });

        function showTab(i, focus) {
            tabs.forEach(function (t, k) { t.setAttribute('aria-selected', String(k === i)); t.setAttribute('tabindex', k === i ? '0' : '-1'); });
            panels.forEach(function (p, k) { p.hidden = k !== i; });
            accBtns.forEach(function (b, k) { b.setAttribute('aria-expanded', String(k === i)); });
            if (focus) tabs[i].focus();
        }
        function applyMode() {
            if (mqAccordion.matches) {
                // accordion: panels follow their own button state
                panels.forEach(function (p, k) { p.hidden = accBtns[k].getAttribute('aria-expanded') !== 'true'; });
            } else {
                var current = tabs.findIndex(function (t) { return t.getAttribute('aria-selected') === 'true'; });
                showTab(current < 0 ? 0 : current, false);
            }
        }
        tabs.forEach(function (tab, i) {
            tab.addEventListener('click', function () { showTab(i, false); });
            tab.addEventListener('keydown', function (e) {
                var n = -1;
                if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
                if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
                if (e.key === 'Home') n = 0;
                if (e.key === 'End') n = tabs.length - 1;
                if (n >= 0) { e.preventDefault(); showTab(n, true); }
            });
        });
        accBtns.forEach(function (btn, i) {
            btn.addEventListener('click', function () {
                var open = btn.getAttribute('aria-expanded') === 'true';
                btn.setAttribute('aria-expanded', String(!open));
                panels[i].hidden = open;
            });
        });
        mqAccordion.addEventListener('change', applyMode);
        applyMode();
    });

    // ----- Owl carousels: doctors and awards
    function labelOwl($el, what) {
        $el.find('.owl-prev').removeAttr('role').attr('aria-label', 'Previous ' + what);
        $el.find('.owl-next').removeAttr('role').attr('aria-label', 'Next ' + what);
        $el.find('.owl-dot').each(function (i) { window.jQuery(this).removeAttr('role').attr('aria-label', what + ' page ' + (i + 1)); });
    }
    function initOwl(selector, what, opts) {
        if (!window.jQuery || !window.jQuery.fn.owlCarousel) return;
        window.jQuery(selector).each(function () {
            var $el = window.jQuery(this);
            $el.on('initialized.owl.carousel refreshed.owl.carousel', function () { setTimeout(function () { labelOwl($el, what); }); });
            $el.owlCarousel(Object.assign({
                loop: false, rewind: true, margin: 16, nav: true, dots: false, autoplay: false,
                smartSpeed: reduceMotion ? 0 : 450,
                navText: ['<i class="fas fa-chevron-left" aria-hidden="true"></i>', '<i class="fas fa-chevron-right" aria-hidden="true"></i>']
            }, opts));
            $el.on('keydown', function (e) {
                if (e.key === 'ArrowLeft') { e.preventDefault(); $el.trigger('prev.owl.carousel'); }
                if (e.key === 'ArrowRight') { e.preventDefault(); $el.trigger('next.owl.carousel'); }
            });
        });
    }
    function initCarousels() {
        initOwl('[data-doctor-carousel]', 'doctors', { responsive: { 0: { items: 1 }, 576: { items: 2 }, 992: { items: 3 }, 1200: { items: 4 } } });
        initOwl('[data-awards-slider]', 'awards', { dots: true, nav: false, autoplay: !reduceMotion, autoplayTimeout: 6000, autoplayHoverPause: true, responsive: { 0: { items: 1 }, 576: { items: 2 } } });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initCarousels); else initCarousels();
})();
