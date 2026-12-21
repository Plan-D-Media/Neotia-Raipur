/*
 * Round 6: lead client — one place for everything the browser contributes to the
 * "no lead is ever lost" pipeline. Loaded before custom_form.js (footer.ejs).
 *
 *  - Attribution: on the first page view of a session the UTMs, click ids, landing page and
 *    referrer are captured; first-touch and last-touch live in the nbr_attr cookie
 *    (30 days, SameSite=Lax, first-party, no personal data).
 *  - Idempotency: every form gets a fresh key when the page loads; the server treats a
 *    repeat of the same key as the same lead (nothing duplicated).
 *  - Safety net: if the request fails, the lead is kept in localStorage and retried with
 *    the SAME key when the connection returns and on the next page load. The success
 *    message is shown only after the server confirms.
 *
 * No personal data goes into analytics or the URL; the queue lives only in this browser.
 */
(function () {
    'use strict';

    var COOKIE = 'nbr_attr';
    var QUEUE_KEY = 'nbr_pending_leads';
    var THIRTY_DAYS = 30 * 24 * 60 * 60;

    // --- small helpers -------------------------------------------------------

    function getCookie(name) {
        var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
        return m ? decodeURIComponent(m[1]) : '';
    }
    function setCookie(name, value, maxAgeSeconds) {
        document.cookie = name + '=' + encodeURIComponent(value) +
            '; path=/; max-age=' + maxAgeSeconds + '; SameSite=Lax' +
            (location.protocol === 'https:' ? '; Secure' : '');
    }
    function uuid() {
        if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
        return 'k-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
    }

    // --- attribution ---------------------------------------------------------

    function currentTouch() {
        var params = new URLSearchParams(location.search);
        var touch = {};
        ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'].forEach(function (k) {
            var v = params.get(k);
            if (v) touch[k] = String(v).slice(0, 300);
        });
        var ref = document.referrer || '';
        var external = false;
        try {
            external = !!ref && new URL(ref).host !== location.host;
        } catch (e) { /* unparseable referrer */ }
        if (external) touch.referrer = ref.slice(0, 500);
        if (Object.keys(touch).length) {
            touch.landing_page = (location.pathname + location.search).slice(0, 500);
            touch.at = new Date().toISOString();
        }
        return touch;
    }

    function recordAttribution() {
        var stored = {};
        try { stored = JSON.parse(getCookie(COOKIE) || '{}'); } catch (e) { stored = {}; }
        var now = currentTouch();
        if (!stored.first || !stored.first.at) {
            // very first page view we can see: even a direct visit records the landing page
            stored.first = Object.keys(now).length ? now : {
                landing_page: (location.pathname + location.search).slice(0, 500),
                at: new Date().toISOString()
            };
        }
        if (Object.keys(now).length) stored.last = now; // a new campaign/referrer touch
        if (!stored.last) stored.last = stored.first;
        setCookie(COOKIE, JSON.stringify(stored), THIRTY_DAYS);
    }

    // --- per-form bookkeeping (idempotency key, honeypot, load time) ---------

    var LEAD_FORM_SELECTOR = [
        '#book-appointment-form-step-1', '#book-appointment-form-step-2',
        '#book-appointment-form', '#book-appointment-form-pop-step-1',
        '#book-appointment-form-pop-step-2', '#book-appointment-form-pop',
        '#request-a-callback-pop', '#popAppointmentFormStep1', '#popAppointmentFormStep2',
        'form[action="/contact"]', 'form[action^="/form-sub/"]', 'form[action="/book-an-appointment"]'
    ].join(',');

    function ensureHidden(form, name, value) {
        var input = form.querySelector('input[name="' + name + '"]');
        if (!input) {
            input = document.createElement('input');
            input.type = 'hidden';
            input.name = name;
            form.appendChild(input);
        }
        if (value !== undefined) input.value = value;
        return input;
    }

    function prepareForms() {
        var loadedAt = Date.now();
        document.querySelectorAll(LEAD_FORM_SELECTOR).forEach(function (form) {
            if (form.dataset.nbrPrepared) return;
            form.dataset.nbrPrepared = '1';
            ensureHidden(form, 'nbr_key', uuid());
            var tts = ensureHidden(form, 'nbr_tts', '0');
            form.addEventListener('submit', function () {
                tts.value = String(Date.now() - loadedAt);
            }, true);
            // honeypot for scripted bots (humans never see it; CSS keeps it off-screen)
            if (!form.querySelector('input[name="website"]')) {
                var trap = document.createElement('input');
                trap.type = 'text';
                trap.name = 'website';
                trap.tabIndex = -1;
                trap.autocomplete = 'off';
                trap.setAttribute('aria-hidden', 'true');
                trap.style.cssText = 'position:absolute;left:-9999px;top:auto;height:1px;width:1px;opacity:0;';
                form.appendChild(trap);
            }
        });
    }

    // The 2-step forms create the lead at step 2: both steps must carry the SAME key,
    // and a fresh key is needed after a successful booking (round2.js resets the form).
    function keyOf(form) {
        var input = form && form.querySelector('input[name="nbr_key"]');
        return input ? input.value : uuid();
    }

    // --- the offline/failure safety net ---------------------------------------

    function readQueue() {
        try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); } catch (e) { return []; }
    }
    function writeQueue(q) {
        try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); } catch (e) { /* storage full/blocked */ }
    }
    function enqueue(url, fields) {
        var q = readQueue().filter(function (item) { return item.fields.nbr_key !== fields.nbr_key; });
        q.push({ url: url, fields: fields, at: new Date().toISOString() });
        writeQueue(q);
    }
    function dequeue(key) {
        writeQueue(readQueue().filter(function (item) { return item.fields.nbr_key !== key; }));
    }

    var replaying = false;
    function replayQueue() {
        if (replaying || !navigator.onLine) return;
        var q = readQueue();
        if (!q.length) return;
        replaying = true;
        var next = function (i) {
            if (i >= q.length) { replaying = false; return; }
            var item = q[i];
            postFields(item.url, item.fields).then(function (json) {
                if (json && json.conversion && window.nbrConversion) window.nbrConversion(json.conversion);
                if (json && (json.rettype === 'success' || json.success)) dequeue(item.fields.nbr_key);
                // a server-side validation error will never succeed: drop it after 10 tries
                else if (json && json.rettype === 'error') {
                    item.fields.nbr_tries = (item.fields.nbr_tries || 0) + 1;
                    if (item.fields.nbr_tries >= 10) dequeue(item.fields.nbr_key);
                    else writeQueue(readQueue());
                }
                next(i + 1);
            }).catch(function () { replaying = false; /* still offline: try again later */ });
        };
        next(0);
    }

    // --- transport -------------------------------------------------------------

    function csrfHeader() {
        var token = getCookie('nbr_csrf');
        return token ? { 'X-NBR-CSRF': token } : {};
    }

    function postFields(url, fields) {
        var body = new URLSearchParams();
        Object.keys(fields).forEach(function (k) {
            if (k !== 'nbr_tries') body.append(k, fields[k]);
        });
        return fetch(url, {
            method: 'POST',
            headers: Object.assign({
                'Content-Type': 'application/x-www-form-urlencoded',
                'Accept': 'application/json'
            }, csrfHeader()),
            body: body.toString(),
            cache: 'no-cache'
        }).then(function (res) { return res.json(); });
    }

    function fieldsFrom(formData) {
        var fields = {};
        formData.forEach(function (value, key) {
            if (typeof value === 'string') fields[key] = value;
        });
        return fields;
    }

    function callUsMessage() {
        var number = (window.NEOTIA_CONFIG && window.NEOTIA_CONFIG.appointmentNumber) || '0771 651 5000';
        return 'We could not reach the server. Please call ' + number +
            '. We have also kept your request and will keep retrying automatically.';
    }

    /**
     * Send a lead form. Network failure -> the lead is parked in localStorage (same
     * idempotency key) and retried on 'online' and on the next page load; the promise
     * resolves with a synthetic error message telling the visitor to call.
     * A JSON response is returned as-is: the caller shows success ONLY on rettype success.
     */
    function send(url, formData, formEl) {
        var fields = fieldsFrom(formData instanceof FormData ? formData : new FormData(formEl));
        if (!fields.nbr_key) fields.nbr_key = keyOf(formEl);
        return postFields(url, fields).then(function (json) {
            dequeue(fields.nbr_key);
            // Forms that confirm in place: the server sends a one-time conversion token with a
            // confirmed save, and the tracking partial fires the Google Ads conversion for it
            // once (partials/tracking.ejs). Forms that end on a thank-you page get no token --
            // that page records the conversion -- and a validation error carries none either.
            if (json && json.conversion && window.nbrConversion) window.nbrConversion(json.conversion);
            // a confirmed success means this key is done: the next booking needs a new one
            if (json && (json.rettype === 'success' || json.success) && formEl) {
                var keyInput = formEl.querySelector('input[name="nbr_key"]');
                if (keyInput && fields.step !== '1') keyInput.value = uuid();
            }
            return json;
        }).catch(function () {
            enqueue(url, fields);
            return { rettype: 'error', status: 'offline', retmessage: callUsMessage(), queued: true };
        });
    }

    // --- boot --------------------------------------------------------------------

    recordAttribution();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { prepareForms(); replayQueue(); });
    } else {
        prepareForms();
        replayQueue();
    }
    window.addEventListener('online', replayQueue);
    // modals injected later (footer <template>) get their keys when they open
    document.addEventListener('shown.bs.modal', prepareForms, true);
    setInterval(prepareForms, 4000); // belt and braces for late-rendered forms

    window.NBRLead = { send: send, replayQueue: replayQueue, _queue: readQueue };
})();
