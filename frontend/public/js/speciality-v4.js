/**
 * Round 8 speciality pages (content version 4).
 *
 *  - "On this page" links scroll smoothly to their section and move keyboard focus there,
 *    so a keyboard or screen-reader user lands on the heading, not back at the top.
 *    The offset under the sticky header is CSS (scroll-margin-top, brand.css).
 *  - The "Book a consultation" band submits through the lead client (NBRLead), so it gets
 *    the same CSRF token, idempotency key, attribution and offline retry as every other form.
 *
 * The FAQ accordion is the site's shared one (public/js/speciality-extras.js).
 */
(function () {
    'use strict';

    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ----- jump links ---------------------------------------------------------------------
    document.querySelectorAll('.v4-jump__link').forEach(function (link) {
        link.addEventListener('click', function (event) {
            var target = document.getElementById(link.getAttribute('href').slice(1));
            if (!target) return;
            event.preventDefault();
            target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
            // Move focus without a second jump: scrollIntoView has already positioned the page.
            var heading = target.matches('h2, h3') ? target : target.querySelector('h2, h3') || target;
            if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
            heading.focus({ preventScroll: true });
            if (history.replaceState) history.replaceState(null, '', link.getAttribute('href'));
        });
    });

    // ----- booking band -------------------------------------------------------------------
    var form = document.getElementById('bookingBandForm');
    if (!form) return;
    var message = document.getElementById('bandMessage');
    var submit = form.querySelector('.v4-book__submit');

    function say(text, isError) {
        if (!message) return;
        message.textContent = text;
        message.className = 'v4-book__message' + (text ? (isError ? ' is-error' : ' is-success') : '');
    }

    form.addEventListener('submit', function (event) {
        event.preventDefault();
        say('');

        var name = form.querySelector('#band_name');
        var phone = form.querySelector('#band_mobile');
        var consent = form.querySelector('#band_consent');
        if (!name.value.trim()) { say('Please enter the patient name.', true); name.focus(); return; }
        if (!/^[0-9]{10}$/.test(phone.value.trim())) { say('Please enter a 10-digit mobile number.', true); phone.focus(); return; }
        if (!consent.checked) { say('Please tick the consent box so we may contact you.', true); consent.focus(); return; }

        submit.disabled = true;
        var original = submit.textContent;
        submit.textContent = 'Please wait…';

        var done = function (json) {
            submit.disabled = false;
            submit.textContent = original;
            if (json && (json.rettype === 'success' || json.success)) {
                // one-time Google Ads conversion for this saved lead; nbrConversion ignores a
                // token it has already fired, so the NBRLead path above cannot double count
                if (json.conversion && window.nbrConversion) window.nbrConversion(json.conversion);
                say(json.retmessage || 'Thank you. We will call you to confirm your appointment.', false);
                form.reset();
            } else {
                say((json && json.retmessage) || 'We could not register your request. Please call us instead.', true);
            }
        };

        if (window.NBRLead && window.NBRLead.send) {
            window.NBRLead.send(form.getAttribute('action'), new FormData(form), form).then(done).catch(function () {
                done({ rettype: 'error', retmessage: 'We could not reach the server. Please call us instead.' });
            });
            return;
        }
        // NBRLead is always loaded in the footer; this is the belt-and-braces path.
        fetch(form.getAttribute('action'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
            body: new URLSearchParams(new FormData(form)).toString()
        }).then(function (r) { return r.json(); }).then(done).catch(function () {
            done({ rettype: 'error', retmessage: 'We could not reach the server. Please call us instead.' });
        });
    });
})();
