/**
 * Speciality pages: FAQ accordion, testimonials slider (views/partials/speciality-extras.ejs),
 * and Round 21: the jump-chip row's edge fades and the "Read more" toggle on the
 * "How we care for you" cards.
 */
(function () {
    'use strict';

    // ----- Round 21: edge fades on the scrollable jump-chip row.
    // The fade on a side shows only while the row can still scroll that way.
    document.querySelectorAll('[data-jump-scroll]').forEach(function (wrap) {
        var row = wrap.querySelector('.v4-jump__row');
        if (!row) return;
        function update() {
            var max = row.scrollWidth - row.clientWidth;
            wrap.classList.toggle('can-left', row.scrollLeft > 2);
            wrap.classList.toggle('can-right', max > 2 && row.scrollLeft < max - 2);
        }
        row.addEventListener('scroll', update, { passive: true });
        window.addEventListener('resize', update);
        update();
    });

    // ----- Round 21: "Read more" on the care cards. The clamp applies only once JS
    // runs (html.v4-clamp), so without JavaScript the full text always shows and
    // there are no buttons. A button is added only to a card whose body overflows
    // the clamp, measured after the web font has loaded and again on resize.
    var cardBodies = document.querySelectorAll('.v4-card .v4-card__body');
    if (cardBodies.length) {
        document.documentElement.classList.add('v4-clamp');

        function buttonFor(card) {
            return card.querySelector('.v4-card__more');
        }

        function refresh() {
            cardBodies.forEach(function (body) {
                var card = body.closest('.v4-card');
                if (card.classList.contains('is-open')) return; // keep an opened card open
                var btn = buttonFor(card);
                var overflows = body.scrollHeight > body.clientHeight + 1;
                if (overflows && !btn) {
                    btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'v4-card__more';
                    btn.textContent = 'Read more';
                    btn.setAttribute('aria-expanded', 'false');
                    btn.setAttribute('aria-controls', body.id);
                    btn.addEventListener('click', function () {
                        var open = card.classList.toggle('is-open');
                        btn.setAttribute('aria-expanded', String(open));
                        btn.textContent = open ? 'Read less' : 'Read more';
                    });
                    card.classList.add('has-more');
                    card.appendChild(btn);
                } else if (!overflows && btn) {
                    card.classList.remove('has-more');
                    btn.remove();
                }
            });
        }

        var timer = null;
        window.addEventListener('resize', function () {
            clearTimeout(timer);
            timer = setTimeout(refresh, 150);
        });
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(refresh);
        }
        refresh();
    }

    // ----- FAQ accordion: all closed to start; native button handles Enter/Space, arrows move between questions
    document.querySelectorAll('[data-faq-accordion]').forEach(function (accordion) {
        var buttons = Array.prototype.slice.call(accordion.querySelectorAll('.faq-accordion-button'));

        buttons.forEach(function (button, index) {
            button.addEventListener('click', function () {
                var open = button.getAttribute('aria-expanded') === 'true';
                button.setAttribute('aria-expanded', String(!open));
                document.getElementById(button.getAttribute('aria-controls')).hidden = open;
            });

            button.addEventListener('keydown', function (event) {
                var target = null;
                if (event.key === 'ArrowDown') target = buttons[(index + 1) % buttons.length];
                else if (event.key === 'ArrowUp') target = buttons[(index - 1 + buttons.length) % buttons.length];
                else if (event.key === 'Home') target = buttons[0];
                else if (event.key === 'End') target = buttons[buttons.length - 1];
                if (target) {
                    event.preventDefault();
                    target.focus();
                }
            });
        });
    });

    // ----- Testimonials slider
    if (!window.jQuery || !jQuery.fn.owlCarousel) return;
    var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    jQuery('[data-testimonial-slider]').each(function () {
        var slider = jQuery(this);

        // Owl's controls ship without names, and its arrows are marked role="presentation"
        function labelControls() {
            slider.find('.owl-prev').removeAttr('role').attr('aria-label', 'Previous testimonials');
            slider.find('.owl-next').removeAttr('role').attr('aria-label', 'Next testimonials');
            slider.find('.owl-dot').each(function (i) {
                jQuery(this).removeAttr('role').attr('aria-label', 'Go to testimonials ' + (i + 1));
            });
        }
        slider.on('initialized.owl.carousel refreshed.owl.carousel changed.owl.carousel', function () {
            setTimeout(labelControls);
        });

        slider.owlCarousel({
            loop: false,
            rewind: true,
            margin: 24,
            nav: true,
            dots: true,
            navText: ['<i class="fas fa-chevron-left" aria-hidden="true"></i>', '<i class="fas fa-chevron-right" aria-hidden="true"></i>'],
            autoplay: !reducedMotion,
            autoplayTimeout: 6000,
            autoplayHoverPause: true,
            smartSpeed: reducedMotion ? 0 : 500,
            responsive: {
                0: { items: 1 },
                768: { items: 2 },
                992: { items: 3 }
            }
        });
        labelControls();

        // Autoplay also pauses while keyboard focus is inside the slider. Owl restarts it on mouseleave
        // regardless, so that case is checked as well.
        function focusInside() {
            return slider[0].contains(document.activeElement);
        }
        if (!reducedMotion) {
            slider.on('focusin', function () { slider.trigger('stop.owl.autoplay'); });
            slider.on('focusout', function () {
                setTimeout(function () {
                    if (!focusInside() && !slider.is(':hover')) slider.trigger('play.owl.autoplay');
                });
            });
            slider.on('mouseleave', function () {
                setTimeout(function () { if (focusInside()) slider.trigger('stop.owl.autoplay'); });
            });
        }

        // Left / right arrows move the slider when it, or a control inside it, has focus
        slider.on('keydown', function (event) {
            if (event.key === 'ArrowLeft') {
                event.preventDefault();
                slider.trigger('prev.owl.carousel');
            } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                slider.trigger('next.owl.carousel');
            }
        });
    });
})();
